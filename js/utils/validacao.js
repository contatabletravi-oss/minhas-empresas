// Validações de documentos brasileiros.
export function cnpjValido(valor) {
  const d = (valor || '').replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = n => {                       // dígito verificador (módulo 11)
    let soma = 0, peso = n - 7;
    for (let i = 0; i < n; i++) { soma += d[i] * peso--; if (peso < 2) peso = 9; }
    const r = soma % 11; return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === +d[12] && dv(13) === +d[13];
}
export const soDigitos = s => (s || '').replace(/\D/g, '');
