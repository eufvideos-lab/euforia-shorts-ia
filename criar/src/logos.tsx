// Marcas dos dois editores, no estilo da Euforia Play: o símbolo da Euforia (as 3 barras) + o nome, em cor chapada.
// Os SVGs têm o texto já em curvas (Archivo Black); os originais ficam em marcas/.
import React from 'react';
import cutEscuro from './marcas/euforia-cut-fundo-escuro.svg';
import cutClaro from './marcas/euforia-cut-fundo-claro.svg';
import figEscuro from './marcas/elfig-fundo-escuro.svg';
import figClaro from './marcas/elfig-fundo-claro.svg';

export function LogoCut({ altura = 26, claro = true }: { altura?: number; claro?: boolean }) {
  return <img src={claro ? cutEscuro : cutClaro} alt="Euforia Cut" style={{ height: altura, display: 'block' }} />;
}

export function LogoElfig({ altura = 26, claro = true }: { altura?: number; claro?: boolean }) {
  return <img src={claro ? figEscuro : figClaro} alt="Elfig" style={{ height: altura, display: 'block' }} />;
}
