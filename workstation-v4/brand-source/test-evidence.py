import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'resources/workflow-skills/sec-forge/scripts/evidence.py'
spec = importlib.util.spec_from_file_location('evidence', SCRIPT)
evidence = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='sec-forge-')
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def cli(self, *args):
        return subprocess.run([sys.executable, str(SCRIPT), *map(str, args)],
                              capture_output=True, encoding='utf-8')

    def test_unicode_text_pagination(self):
        file = self.root / '中文 空格.txt'
        file.write_text('标题\nMatch one\n无关\nMATCH two\nmatch three\n', encoding='utf-8-sig')
        result = self.cli('page', file, '--contains', 'match', '--offset', 1, '--limit', 1)
        self.assertEqual(result.returncode, 0, result.stderr)
        data = json.loads(result.stdout)
        self.assertEqual(data['totalMatched'], 3)
        self.assertEqual(data['nextOffset'], 2)
        self.assertEqual(data['items'][0]['index'], 3)
        self.assertEqual(data['items'][0]['text'], 'MATCH two')

    def test_json_and_explicit_truncation(self):
        file = self.root / 'refs.json'
        file.write_text(json.dumps({'refs': [{'addr': 12}, 'x' * 60]}), encoding='utf-8')
        result = self.cli('page', file, '--format', 'json', '--key', 'refs', '--item-chars', 16)
        self.assertEqual(result.returncode, 0, result.stderr)
        data = json.loads(result.stdout)
        self.assertEqual(data['returned'], 2)
        self.assertIsNone(data['nextOffset'])
        self.assertEqual(data['items'][0]['text'], '{"addr": 12}')
        self.assertTrue(data['items'][1]['truncated'])
        self.assertEqual(len(data['items'][1]['text']), 16)

    def test_errors_are_not_success(self):
        file = self.root / 'bad.txt'
        file.write_bytes(b'\xff\xfe\x80')
        for args in [('page', file), ('page', self.root / 'missing'),
                     ('page', file, '--limit', '201'), ('page', file, '--offset', '-1')]:
            result = self.cli(*args)
            self.assertNotEqual(result.returncode, 0, args)
            self.assertEqual(result.stdout, '', args)
            self.assertTrue(result.stderr)

    def test_discovery_is_path_only(self):
        with patch.object(evidence.shutil, 'which', side_effect=lambda x: '/tools/r2' if x == 'r2' else None):
            data = evidence.discover(['radare2', 'jadx'])
        self.assertFalse(data['executed'])
        self.assertEqual(data['mcpConnected'], 'NOT_CHECKED')
        self.assertEqual(data['tools'], [{'name': 'radare2', 'path': '/tools/r2'}, {'name': 'jadx', 'path': None}])

    def test_local_reference_search(self):
        (self.root / 'topic.md').write_text('# 标题\nPCLNTAB details\n', encoding='utf-8')
        result = self.cli('search', 'pclntab', '--root', self.root)
        self.assertEqual(result.returncode, 0, result.stderr)
        data = json.loads(result.stdout)
        hit = json.loads(data['items'][0]['text'])
        self.assertEqual(hit['file'], 'topic.md')
        self.assertEqual(hit['line'], 2)
        self.assertEqual(data['totalMatched'], 1)


if __name__ == '__main__':
    unittest.main()
