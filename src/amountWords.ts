const small = 'ZERO ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE TEN ELEVEN TWELVE THIRTEEN FOURTEEN FIFTEEN SIXTEEN SEVENTEEN EIGHTEEN NINETEEN'.split(' ');
const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];

const groupWords = (value: number): string => {
  if (value < 20) return small[value];
  if (value < 100) return tens[Math.floor(value / 10)] + (value % 10 ? '-' + small[value % 10] : '');
  const remainder = value % 100;
  return small[Math.floor(value / 100)] + ' HUNDRED' + (remainder ? ' AND ' + groupWords(remainder) : '');
};

export const formatAmountWords = (text: string, currency: string): string => {
  const normalized = text.trim().replace(/[,，]/g, '');
  if (!/^\d+(?:\.\d+)?$/.test(normalized) || !currency.trim()) return '';
  const [whole, fraction = ''] = normalized.split('.');
  const cents = Number(fraction.padEnd(2, '0').slice(0, 2)) + (Number(fraction[2]) >= 5 ? 1 : 0);
  let units = Number(whole) + Math.floor(cents / 100);
  if (!Number.isSafeInteger(units) || units >= 1e12) return '';
  const parts: string[] = [];
  for (const scale of ['', 'THOUSAND', 'MILLION', 'BILLION']) {
    const group = units % 1000;
    if (group) parts.unshift([groupWords(group), scale].filter(Boolean).join(' '));
    units = Math.floor(units / 1000);
  }
  const remainder = cents % 100;
  const words = (parts.join(' ') || 'ZERO') + (remainder ? ' AND ' + groupWords(remainder) + (remainder === 1 ? ' CENT' : ' CENTS') : '');
  return `TOTAL SAY IN ${currency.trim().toUpperCase()}: ${words} ONLY.`;
};
