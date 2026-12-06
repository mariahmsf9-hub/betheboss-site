const ranks = ['Recruta','Soldado','Cabo','3º Sargento','2º Sargento','1º Sargento','Subtenente','Tenente','BOSS'];

export const landingAssets = [
  'index.html', 'premium.css', 'premium.js', 'marketing.js', 'marketing.css',
  'comercial-media/logo-oficial.png',
  'comercial-media/missoes.jpg',
  ...[
    '01-hero','02-ponto-de-partida','03-missoes-diarias','04-progresso',
    '05-mediapipe','06-ligas','07-arsenal','11-central-de-comando-faq',
    'brasoes-ligas','passe-operadores',
  ].map(name => 'comercial-media/v2/' + name + '.webp'),
  ...['m','f'].flatMap(letter => ranks.flatMap((rank,index) => {
    const number = String(index + 1).padStart(2,'0');
    const folder = letter === 'm' ? 'avatares-masculinos' : 'avatares-femininos';
    return [`comercial-media/v2/${letter}-${number}.webp`, `${folder}/${number} - ${rank}.png`];
  })),
];
export const authAssets = ['auth/index.html','auth/auth.css','auth/auth.mjs'];

export const zeroAssets = [
  'index.html','admin.html','operacao-zero.css','operacao-zero.js','admin.js','admin.css',
  'BarlowCondensed-ExtraBold.ttf','BarlowCondensed-OFL.txt',
].map(file => 'operacao-zero/'+file);
