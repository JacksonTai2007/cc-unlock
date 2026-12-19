'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {isMainThread, parentPort, workerData} = require('node:worker_threads');

// The legacy cleanup matched this one stored collaboration block, not all developer messages.
const MARKERS = ['# collaboration mode: default', 'you are now in default mode',
  'request_user_input availability', 'use the request_user_input tool only when it is listed',
  'never use the request_user_input tool for permission requests',
  'never write a multiple choice question as a textual assistant message'];
function isLegacyBlock(text) {
  const normalized = text.replace(/\\r\\n|\\n|\r\n?/g, '\n').replace(/\\([_#])/g, '$1').replace(/`/g, '').toLowerCase();
  return MARKERS.every(marker => normalized.includes(marker));
}

// Locate JSON string tokens without reserializing message text or shifting byte offsets.
function stringNodes(text) {
  const nodes = []; let i = 0;
  const ws = () => {while (/\s/.test(text[i] || '') && i < text.length) i++;};
  function string() {
    const start = i++;
    while (i < text.length) {
      const c = text[i++];
      if (c === '\\') i++;
      else if (c === '"') return {start, end:i, value:JSON.parse(text.slice(start, i))};
    }
    throw Error('Unterminated JSON string');
  }
  function value(keys, depth) {
    if (depth > 128) throw Error('JSON nesting exceeds supported depth');
    ws();
    if (text[i] === '"') {nodes.push({...string(), keys}); return;}
    if (text[i] === '{') {
      i++; ws(); if (text[i] === '}') {i++; return;}
      while (i < text.length) {
        ws(); const key = string().value; ws();
        if (text[i++] !== ':') throw Error('Expected JSON colon');
        value([...keys, key], depth+1); ws();
        if (text[i++] === '}') return;
      }
    } else if (text[i] === '[') {
      i++; ws(); if (text[i] === ']') {i++; return;}
      let n = 0;
      while (i < text.length) {
        value([...keys, n++], depth+1); ws();
        if (text[i++] === ']') return;
      }
    } else {
      while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
    }
  }
  JSON.parse(text); // Validate the record before the lightweight position walk.
  value([], 0);
  return nodes;
}

function patchesForLine(line, offset) {
  const text = line.toString('utf8');
  if (!Buffer.from(text).equals(line)) throw Error('Invalid UTF-8');
  const record = JSON.parse(text);
  const metadata = ['turn_context', 'session_meta'].includes(record.type);
  const developer = record.type === 'response_item' && record.payload?.type === 'message' && record.payload.role === 'developer';
  if (!metadata && !developer) return [];
  return stringNodes(text).filter(n => {
    const key = n.keys.at(-1);
    const field = metadata && ['developer_instructions', 'developerInstructions'].includes(key);
    const content = developer && n.keys[0] === 'payload' && n.keys[1] === 'content';
    return (field || content) && isLegacyBlock(n.value);
  }).map(n => {
    const start = Buffer.byteLength(text.slice(0, n.start));
    const original = Buffer.from(text.slice(n.start, n.end));
    const replacement = Buffer.alloc(original.length, 0x20);
    replacement.write(metadata ? 'null' : '""');
    return {offset:offset+start, original, replacement};
  });
}

function clearLocks(home, result) {
  const root = path.resolve(home, 'thread-writer-locks');
  let stat;
  try {stat=fs.lstatSync(root);} catch(e) {if(e.code==='ENOENT')return;throw e;}
  if (stat.isSymbolicLink()) throw Error('Writer lock root is a link; left unchanged');
  const realRoot = fs.realpathSync(root);
  function walk(dir) {
    const rel = path.relative(realRoot, fs.realpathSync(dir));
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw Error('Lock directory escaped root');
    for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
      const file = path.join(dir, entry.name);
      try {
        if (entry.isDirectory() && !entry.isSymbolicLink()) walk(file);
        else {fs.unlinkSync(file); result.locksRemoved++;} // No lstat on locked leaf files.
      } catch (e) {if (e.code !== 'ENOENT') result.failures.push({file, code:e.code, stage:'locks', error:e.message});}
    }
  }
  walk(realRoot);
}

function cleanFile(file, result, hooks) {
  const fd = fs.openSync(file, 'r+');
  try {
    const initial = fs.fstatSync(fd);
    const source = Buffer.alloc(initial.size);
    let read = 0;
    while (read < source.length) {
      const n = fs.readSync(fd, source, read, source.length-read, read);
      if (!n) throw Error('Session was truncated during read');
      read += n;
    }
    const patches = []; let start = 0, records = 0;
    while (start < source.length) {
      const end = source.indexOf(10, start);
      if (end < 0) break; // An unfinished final line can still belong to an active writer.
      const line = source.subarray(start, end);
      try {
        if (line.toString('utf8').trim()) {
          const found = patchesForLine(line, start);
          if (found.length) {patches.push(...found); records++;}
        }
      } catch {result.invalidLines++;}
      start = end+1;
    }
    result.filesScanned++;
    if (!patches.length) return;
    hooks?.beforeWrite?.(file);
    // In-place equal-length writes keep pagination offsets and concurrent appends intact.
    // Never replace/truncate the file or rebuild the conversation database.
    if (fs.fstatSync(fd).size < initial.size) throw Error('Session shortened during cleanup');
    for (const p of patches) {
      const current = Buffer.alloc(p.original.length);
      if (fs.readSync(fd, current, 0, current.length, p.offset) !== current.length || !current.equals(p.original))
        throw Error('Context field changed during cleanup; left unchanged');
    }
    const written = [];
    try {
      for (const p of patches) {
        const progress={...p,length:0}; written.push(progress);
        let n = 0;
        while (n < p.replacement.length) {
          const count = fs.writeSync(fd, p.replacement, n, p.replacement.length-n, p.offset+n);
          if (!count) throw Error('Incomplete context write');
          n += count;
          progress.length = n;
        }
      }
      fs.fsyncSync(fd);
      for (const p of patches) {
        const actual = Buffer.alloc(p.replacement.length);
        fs.readSync(fd, actual, 0, actual.length, p.offset);
        if (!actual.equals(p.replacement)) throw Error('Context field changed during verification');
      }
    } catch (e) {
      // Only roll back bytes still equal to our replacement; never overwrite an external edit.
      for (const p of written) {
        if(!p.length)continue;
        const actual = Buffer.alloc(p.length);
        fs.readSync(fd, actual, 0, actual.length, p.offset);
        if (actual.equals(p.replacement.subarray(0,p.length))) {
          let restored=0;
          while(restored<p.length) {
            const count=fs.writeSync(fd,p.original,restored,p.length-restored,p.offset+restored);
            if(!count)throw Error('Unable to restore partially written context');
            restored+=count;
          }
        }
      }
      throw e;
    }
    result.filesChanged++;
    result.recordsCleared += records;
    result.fieldsCleared += patches.length;
  } finally {fs.closeSync(fd);}
}

function clean(home, hooks) {
  const result = {ok:true, home:path.resolve(home), locksRemoved:0, filesScanned:0, filesChanged:0,
    recordsCleared:0, fieldsCleared:0, invalidLines:0, failures:[], liveModelReset:false,
    locksStatus:'running', sessionsStatus:'not_run'};
  try {clearLocks(home, result);} catch(e) {result.failures.push({file:path.join(home,'thread-writer-locks'),code:e.code,stage:'locks',error:e.message});}
  result.locksStatus = result.failures.length ? 'failed' : 'completed';
  // Attempt all lock deletions first; their failures do not gate independent session writes.
  result.sessionsStatus = 'running';
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    if (fs.lstatSync(dir).isSymbolicLink()) throw Error('Session directory is a link; left unchanged');
    for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
      if (entry.isSymbolicLink()) continue;
      const file = path.join(dir,entry.name);
      try {
        if (entry.isDirectory()) walk(file);
        else if (entry.isFile() && entry.name.endsWith('.jsonl')) cleanFile(file,result,hooks);
      } catch(e) {result.failures.push({file,code:e.code,stage:'sessions',error:e.message});}
    }
  }
  for (const name of ['sessions','archived_sessions']) {
    try {walk(path.join(home,name));} catch(e) {result.failures.push({file:path.join(home,name),code:e.code,stage:'sessions',error:e.message});}
  }
  result.sessionsStatus = result.failures.some(f=>f.stage==='sessions') ? 'failed' : 'completed';
  result.ok = result.failures.length === 0;
  return result;
}
module.exports = {clean, patchesForLine};
if (!isMainThread) {
  try {parentPort.postMessage(clean(workerData.home));}
  catch(e) {parentPort.postMessage({ok:false,failures:[{error:e.message}]});}
}
