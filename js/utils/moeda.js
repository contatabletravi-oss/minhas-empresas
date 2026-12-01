// Leitura de valores em reais digitados no padrão brasileiro: "1.234,56" -> 1234.56.
export function lerMoeda(texto) {
  const t = String(texto ?? '').replace(/[R$\s]/g, '');
  if (!t) return null;
  const n = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  if (!/^\d+(\.\d{1,2})?$/.test(n)) throw new Error('Valor inválido. Use o formato 1.234,56.');
  return Number(n);
}
