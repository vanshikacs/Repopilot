import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

// The public build contains the lookup view only. Include the license for
// each shipped runtime, icon collection, CSS framework and generated helper.
const notices = [readFileSync('LICENSE', 'utf8')];
for (const name of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'zod',
  'dataloader',
  'tailwindcss',
  'vite',
]) {
  const dir = 'node_modules/' + name;
  const manifest = JSON.parse(readFileSync(dir + '/package.json', 'utf8'));
  const license = readFileSync(dir + (name === 'vite' ? '/LICENSE.md' : '/LICENSE'), 'utf8');
  notices.push(name + '@' + manifest.version + '\n\n' + license);
}
writeFileSync('web/dist/licenses.txt', notices.join('\n\n'));
copyFileSync('evaluation/historical/evidence/observation.json', 'web/dist/historical-observation.json');
