/** Lê o corpo de um pedido inteiro. null = passou do tamanho. */
module.exports = async function corpo(req, maximo = 5e6) {
  const partes = []; let n = 0;
  for await (const p of req) { if ((n += p.length) > maximo) return null; partes.push(p); }
  return Buffer.concat(partes);
};
