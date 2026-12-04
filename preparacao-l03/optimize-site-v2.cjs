const { mkdir, readdir, stat } = require('node:fs/promises');
const { join } = require('node:path');
const sharp = require(process.argv[2]);
const [, , , desktopArt, officialBadges, repo] = process.argv;

// The annual-pass artwork stays outside the repository until installments are verified.
const artNames = ['01-hero', '02-ponto-de-partida', '03-missoes-diarias', '04-progresso', '05-mediapipe', '06-ligas', '07-arsenal', '09-investir-em-voce', '11-central-de-comando-faq'];

async function optimize(input, output, options) {
  const { width, height, format } = await sharp(input).metadata();
  if (format !== 'png' || !width || !height) throw new Error('PNG inválido: ' + input);
  const image = sharp(input);
  if (options.resize) image.resize({ width: options.resize, withoutEnlargement: true });
  await image.webp({ quality: options.quality ?? 89, effort: 6, lossless: options.lossless ?? false }).toFile(output);
  const result = await sharp(output).metadata();
  if (Math.abs(result.width / result.height - width / height) > .002) throw new Error('Proporção divergente: ' + input);
  return (await stat(output)).size;
}

async function main() {
  const destination = join(repo, 'comercial-media', 'v2');
  await mkdir(destination, { recursive: true });
  let originalBytes = 0;
  let newBytes = 0;
  for (const name of artNames) {
    const input = join(desktopArt, name + '.png');
    originalBytes += (await stat(input)).size;
    const bytes = await optimize(input, join(destination, name + '.webp'), { quality: 89 });
    newBytes += bytes;
    console.log(name + '.webp ' + bytes);
  }
  await optimize(officialBadges, join(destination, 'brasoes-ligas.webp'), { lossless: true });
  for (const [directory, prefix] of [['avatares-masculinos','m'], ['avatares-femininos','f']]) {
    const entries = (await readdir(join(repo, directory))).filter(name => /^0[1-9] - .+\.png$/.test(name)).sort();
    if (entries.length !== 9 || entries.some((name, index) => Number(name.slice(0, 2)) !== index + 1)) throw new Error('Patentes incompletas: ' + directory);
    for (const name of entries) {
      await optimize(join(repo, directory, name), join(destination, prefix + '-' + name.slice(0, 2) + '.webp'), { resize: 760, quality: 87 });
    }
  }
  console.log(JSON.stringify({originalBytes,newBytes,originalArts:artNames.length,portraits:18}));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
