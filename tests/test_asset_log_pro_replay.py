"""Exercise the real Japanese post validator on every public replay template."""
import json
from pathlib import Path
import shutil
import subprocess
import unittest

from src.lookthrough.compose import validate_post

ROOT = Path(__file__).resolve().parents[1]


class ReplayPostTest(unittest.TestCase):
    @unittest.skipUnless(shutil.which('node'), 'Requires the PWA Node test runtime')
    def test_post_policy(self):
        code = """
import {replayCard,periods} from './app/replay-model.mjs';
const now=Date.parse('2028-12-31T00:00:00Z');
const history=Array.from({length:91},(_,i)=>({
 date:new Date(now-(90-i)*86400000).toISOString().slice(0,10),
 complete:true,stale:false,total_jpy:1000000+Math.abs(i-45)
}));
const s={history,complete:true,status:'ok',schema_version:1,date:'2028-12-31',
 updated_at:new Date(now).toISOString(),total_jpy:history.at(-1).total_jpy};
const posts=[];
for (const period of Object.keys(periods)) for (const mode of ['digest','quiz','answer']) {
 posts.push(replayCard(s,period,mode,now).caption);
}
console.log(JSON.stringify(posts));
"""
        posts = json.loads(subprocess.check_output(
            ['node', '--input-type=module', '-e', code], cwd=ROOT, encoding='utf-8'))
        self.assertEqual(len(posts), 15)
        for post in posts:
            self.assertEqual(validate_post(post, limit=140), [], post)
