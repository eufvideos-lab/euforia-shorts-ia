// Põe o nome "Euforia Robô" e o ícone Euforia Play no .exe do robô.
// Sem isso o Windows mostra "Electron" e o átomo no Gerenciador de Tarefas, na barra e no atalho.
// Mexe só nos recursos do .exe (ícone e textos de versão); o código do robô não muda.
//
// Uso (precisa do pacote resedit: npm i resedit@2 pe-library):
//   node marca-exe.js "<exe de entrada>" "<exe de saída>" "<icon.ico>" [versão]
// No PC: gere o novo ao lado, renomeie o "Euforia Robô.exe" em uso para .bak (o Windows deixa renomear
// com o app aberto) e ponha o novo no lugar. Vale na próxima vez que o robô abrir.
const ResEdit = require('resedit');
const PE = require('pe-library');
const fs = require('node:fs');

const [, , entrada, saida, ico, versao = '0.4.1', nome = 'Euforia Robô'] = process.argv; // nome: serve também ao Navegador Euforia
if (!entrada || !saida || !ico) { console.error('uso: node marca-exe.js <entrada.exe> <saida.exe> <icon.ico> [versão]'); process.exit(1); }

const exe = PE.NtExecutable.from(fs.readFileSync(entrada), { ignoreCert: true });
const res = PE.NtExecutableResource.from(exe);

const icone = ResEdit.Data.IconFile.from(fs.readFileSync(ico));
const grupos = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const id = grupos.length ? grupos[0].id : 1;
const lang = grupos.length ? grupos[0].lang : 1033;
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, icone.icons.map((i) => i.data));

const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
const textos = {
  FileDescription: nome, ProductName: nome, InternalName: nome,
  OriginalFilename: `${nome}.exe`, CompanyName: 'Grupo Euforia', LegalCopyright: 'Grupo Euforia',
  FileVersion: versao, ProductVersion: versao,
};
for (const l of vi.getAllLanguagesForStringValues()) vi.setStringValues(l, textos);
const [a = 0, b = 0, c = 0] = versao.split('.').map(Number);
vi.setFileVersion(a, b, c, 0);
vi.setProductVersion(a, b, c, 0);
vi.outputToResourceEntries(res.entries);

res.outputResource(exe);
fs.writeFileSync(saida, Buffer.from(exe.generate()));
console.log('ok:', saida);
