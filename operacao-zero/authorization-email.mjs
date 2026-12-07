const headline = 'ALISTAMENTO AUTORIZADO';
const opening = 'Recruta, sua solicitação foi aprovada. Você está autorizado a ingressar no campo de treinamento do BE THE BOSS.';
const earlyAccess = 'Você recebeu acesso antecipado ao BETHEBOSS pelo teste fechado da Google Play. Nesta fase, você pode conhecer o aplicativo antes do lançamento público e receber atualizações durante o teste.';
const action = 'INICIAR TREINAMENTO';
const instructions = [
  'Aceite a participação no teste utilizando a conta Google informada no alistamento.',
  'Instale o aplicativo pela Google Play.',
  'Realize seu cadastro utilizando o e-mail autorizado.',
];
const closing = 'Sua evolução começa agora.';
const signature = 'BE THE BOSS — Central de Comando';
const logo = 'https://bethebossapp.com.br/comercial-media/logo-oficial.png';

export function authorizationEmail(playUrl) {
  return {
    subject: 'BETHEBOSS — Seu alistamento foi autorizado!',
    text: [
      headline, '', opening, '', earlyAccess, '', action, playUrl, '',
      ...instructions.map((step, index) => (index + 1) + '. ' + step),
      '', closing, '', signature,
    ].join('\n'),
    html: `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body bgcolor="#0D150F" style="margin:0;padding:0;background-color:#0D150F;">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#0D150F" style="background-color:#0D150F;">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <!--[if mso]><table role="presentation" border="0" cellpadding="0" cellspacing="0" width="600"><tr><td><![endif]-->
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#0D150F" style="max-width:600px;background-color:#0D150F;border:1px solid #394536;">
        <tr>
          <td align="center" style="padding:24px 20px;border-bottom:1px solid #394536;">
            <img src="${logo}" width="112" alt="BETHEBOSS" style="display:block;width:112px;height:auto;margin:0 auto;color:#F2F2ED;font:700 16px Arial,sans-serif;">
          </td>
        </tr>
        <tr>
          <td style="padding:26px 20px 28px;font-family:Arial,sans-serif;color:#F2F2ED;">
            <h1 style="margin:0 0 16px;color:#C5A66A;font-size:27px;line-height:32px;">${headline}</h1>
            <p style="margin:0 0 22px;color:#F2F2ED;font-size:16px;line-height:25px;">${opening}</p>
            <p style="margin:0 0 22px;color:#F2F2ED;font-size:16px;line-height:25px;">${earlyAccess}</p>
            <table role="presentation" align="center" border="0" cellpadding="0" cellspacing="0" style="margin:0 auto;">
              <tr>
                <td align="center" bgcolor="#C5A66A" style="background-color:#C5A66A;border-radius:4px;mso-padding-alt:14px 20px;">
                  <a href="${playUrl}" style="display:inline-block;padding:14px 20px;mso-padding-alt:0;color:#0D150F;font-family:Arial,sans-serif;font-size:15px;line-height:20px;font-weight:700;text-decoration:none;">${action}</a>
                </td>
              </tr>
            </table>
            <ol style="margin:24px 0 0;padding:0 0 0 23px;color:#F2F2ED;font-size:16px;line-height:25px;">
              ${instructions.map(step => `<li style="margin:0 0 8px;">${step}</li>`).join('\n              ')}
            </ol>
          </td>
        </tr>
        <tr>
          <td style="padding:20px;border-top:1px solid #394536;font-family:Arial,sans-serif;">
            <p style="margin:0 0 8px;color:#F2F2ED;font-size:16px;line-height:24px;">${closing}</p>
            <p style="margin:0;color:#C5A66A;font-size:14px;line-height:21px;font-weight:700;">${signature}</p>
          </td>
        </tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td>
  </tr>
</table>
</body>
</html>`,
  };
}
