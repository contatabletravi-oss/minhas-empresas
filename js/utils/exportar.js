// Exportação de relatórios: Excel (.xlsx via SheetJS), CSV de reserva e PDF (impressão do navegador).
import { dataBR, moeda, esc } from './formatacao.js';

export const fmtCelula = (v, tipo) => v === null || v === undefined || v === '' ? '' : tipo === 'data' ? dataBR(v) : tipo === 'moeda' ? moeda(v) : String(v);

export function paraCSV(cabecalho, linhas) {
  const aspas = s => `"${String(s ?? '').replace(/"/g, '""')}"`;
  return '\ufeff' + [cabecalho, ...linhas].map(l => l.map(aspas).join(';')).join('\r\n');
}

function baixarBlob(nome, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const carregarScript = src => new Promise((ok, falha) => {
  if (window.XLSX) return ok();
  const s = document.createElement('script'); s.src = src; s.onload = ok;
  s.onerror = () => falha(new Error('Não foi possível carregar a biblioteca de Excel.')); document.head.append(s);
});

// colunas: [{rotulo, tipo}]; linhas: matriz de valores brutos; resumo: linhas de texto acima da tabela.
export async function exportarExcel(nomeArquivo, titulo, resumo, colunas, linhas, rodape) {
  const cab = colunas.map(c => c.rotulo);
  const corpo = linhas.map(l => l.map((v, i) => colunas[i].tipo === 'moeda' || colunas[i].tipo === 'num' ? (v ?? '') : fmtCelula(v, colunas[i].tipo)));
  try {
    await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    const aoa = [[titulo], ...resumo.map(r => [r]), [], cab, ...corpo, ...(rodape ? [[], rodape] : [])];
    const ws = window.XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = cab.map((c, i) => ({ wch: Math.min(40, Math.max(c.length + 2, ...corpo.slice(0, 200).map(l => String(l[i] ?? '').length + 2))) }));
    const wb = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(wb, ws, 'Relatório');
    window.XLSX.writeFile(wb, nomeArquivo + '.xlsx');
    return 'xlsx';
  } catch (err) {                                   // sem a biblioteca: CSV, que o Excel também abre
    console.error(err);
    baixarBlob(nomeArquivo + '.csv', new Blob([paraCSV(cab, linhas.map(l => l.map((v, i) => fmtCelula(v, colunas[i].tipo))))], { type: 'text/csv;charset=utf-8' }));
    return 'csv';
  }
}

export function htmlRelatorio(titulo, resumo, colunas, linhas, rodape) {
  const th = colunas.map(c => `<th>${esc(c.rotulo)}</th>`).join('');
  const tr = linhas.map(l => `<tr>${l.map((v, i) => `<td class="${colunas[i].tipo === 'moeda' || colunas[i].tipo === 'num' ? 'd' : ''}">${esc(fmtCelula(v, colunas[i].tipo))}</td>`).join('')}</tr>`).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>
    body{font:11px/1.4 Arial,sans-serif;color:#111;margin:18px}h1{font-size:16px;margin:0 0 4px}.r{color:#555;margin:0 0 2px}
    table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}
    th{background:#eee}td.d{text-align:right}tfoot td{font-weight:bold;background:#f6f6f6}@page{size:A4 landscape;margin:12mm}</style></head>
    <body><h1>${esc(titulo)}</h1>${resumo.map(r => `<p class="r">${esc(r)}</p>`).join('')}
    <table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody>${rodape ? `<tfoot><tr><td colspan="${colunas.length}">${esc(rodape)}</td></tr></tfoot>` : ''}</table></body></html>`;
}

// PDF: abre a janela de impressão do navegador (escolha “Salvar como PDF”).
export function exportarPDF(titulo, resumo, colunas, linhas, rodape) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  f.srcdoc = htmlRelatorio(titulo, resumo, colunas, linhas, rodape);
  f.onload = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); };
  document.body.append(f);
}
