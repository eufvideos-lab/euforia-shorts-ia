// Cifra os tokens das redes (AES-256-GCM). O id da conexão entra na conta: um token copiado para outra linha não abre.
const { createCipheriv, createDecipheriv, randomBytes } = require('node:crypto');

module.exports = function cofre(chaveBase64) {
  const chave = Buffer.from(chaveBase64 || '', 'base64');
  if (chave.length !== 32) throw new Error('CRM_CHAVE precisa ter 32 bytes em base64.');
  return {
    fechar(texto, conexaoId) {
      const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', chave, iv).setAAD(Buffer.from(conexaoId));
      const corpo = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), corpo]).toString('base64');
    },
    abrir(cifrado, conexaoId) {
      const b = Buffer.from(cifrado, 'base64');
      const d = createDecipheriv('aes-256-gcm', chave, b.subarray(0, 12)).setAAD(Buffer.from(conexaoId)).setAuthTag(b.subarray(12, 28));
      return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    }
  };
};
