import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
const pins={
  SALTA_APP_ARCHIVED_TREE: 'c6dd566b30c7dbd2e841b0cdf5dca60d7f18ef23',
  SALTA_COMPOSER_ARCHIVED_TREE: '21c1e6c2083bfae4def1a6d69a54f81a66fae107',
  SALTA_RECOVERY_ARCHIVED_TREE: '31bccbf7be3afd76d4c0012ca0d3962e17f560a2',
  SALTA_REFS_ARCHIVED_TREE: 'd77b342ee8abb8696f92ce4109da241ce71b0dd3',
  SALTA_AUTO_ARCHIVED_TREE: '5b3ae486707fe6c4355af772d2d571cc6bd4e8d1',
  SALTA_RECIPES_ARCHIVED_TREE: '07e8753942c65bf784e9fe614f969dd51b8c24a8',
  SALTA_VERSIONS_ARCHIVED_TREE: '5e0c4c871aa1316eafb1898dac48a1dd318b5356',
  SALTA_HISTORY_ARCHIVED_TREE: '563ddd93f35aae4f6b32cb2db5149f405879e856',
  SALTA_AUTHOR_ARCHIVED_TREE: '3dc093aa21badd7cc979ee508635f30d60dfc7e9',
  SALTA_QUESTOES_LEGACY_TREE: 'dad0480975dd94b6ecc76a9bca6cbb4c9fe83a96',
  SALTA_QUESTOES_PREDECESSOR_206_TREE: 'd11218ba7b4ad5bc58c483828d8b88262c9ab1b0',
  SALTA_QUESTOES_PREDECESSOR_207_TREE: '6b531882428a6068e613306b502a694ff657e5cc',
  SALTA_QUESTOES_PREDECESSOR_208_TREE: '3113973228bf1c6fae79a9ed4f3a130fafb8cdd6',
  SALTA_QUESTOES_PREDECESSOR_210_TREE: 'd41f4071f662c27a7d0cfc43f8b0bb27891d14f4',
};

export function prepareQuestArchives(home,created) {
  const env={};
  for (const [key,sha] of Object.entries(pins)) {
    const dir=path.join(home,key);
    execFileSync('git',['worktree','add','--quiet','--detach',dir,sha],{cwd:root});
    created.push(dir);
    env[key]=dir;
  }
  return env;
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const env=prepareQuestArchives(process.env.RUNNER_TEMP,[]);
  for (const [key,dir] of Object.entries(env)) appendFileSync(process.env.GITHUB_ENV,key+'='+dir+'\n');
}
