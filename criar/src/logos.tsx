// Marcas dos dois editores, escolhidas pelo Henrique em 24/12/2026: Elfig 1 (as 3 barras viram formas) e Euforia Cut 2 (linha do tempo com a agulha).
// Os SVGs têm o texto já em curvas; os originais ficam em marcas/.
import React, { useEffect } from 'react';
import cutEscuro from './marcas/euforia-cut-fundo-escuro.svg';
import cutClaro from './marcas/euforia-cut-fundo-claro.svg';
import figEscuro from './marcas/elfig-fundo-escuro.svg';
import figClaro from './marcas/elfig-fundo-claro.svg';
import cutIcone from './marcas/euforia-cut-icone.svg';
import figIcone from './marcas/elfig-icone.svg';

export function LogoCut({ altura = 26, claro = true }: { altura?: number; claro?: boolean }) {
  return <img src={claro ? cutEscuro : cutClaro} alt="Euforia Cut" style={{ height: altura, display: 'block' }} />;
}

export function LogoElfig({ altura = 26, claro = true }: { altura?: number; claro?: boolean }) {
  return <img src={claro ? figEscuro : figClaro} alt="Elfig" style={{ height: altura, display: 'block' }} />;
}

// ícone e nome na aba do navegador, conforme o editor aberto
export function useIconeDaAba(qual: 'elfig' | 'cut' | 'inicio') {
  useEffect(() => {
    let l = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!l) document.head.appendChild((l = Object.assign(document.createElement('link'), { rel: 'icon' })));
    l.href = qual === 'cut' ? cutIcone : figIcone;
    document.title = qual === 'inicio' ? 'Elfig e Euforia Cut · Grupo Euforia' : qual === 'cut' ? 'Euforia Cut' : 'Elfig';
  }, [qual]);
}
