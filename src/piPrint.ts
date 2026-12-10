import { formatAmountWords } from './amountWords';
import type { PrintRow } from './types';

export const isPiTemplate = (html: string) => html.includes('data-pi-template="true"');

const parseNumber = (text: string | null | undefined) => {
  const value = (text || '').trim().replace(/[,，\s]/g, '').replace(/^(?:[¥￥$€£]|USD|CNY|RMB|EUR|GBP)/i, '');
  return /^-?\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value)) ? Number(value) : undefined;
};

export const renderPi = (
  html: string,
  header: PrintRow,
  details: PrintRow[],
  invoiceNumber: string,
  replaceToken: (token: HTMLElement, record: PrintRow, index: number) => void,
) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  const line = root.querySelector<HTMLTableRowElement>('[data-pi-line]');
  const quantities: number[] = [];
  const amountsInCents: number[] = [];
  if (line) {
    details.forEach((record, index) => {
      const row = line.cloneNode(true) as HTMLTableRowElement;
      row.dataset.printRecordRow = 'true';
      const item = row.querySelector<HTMLElement>('[data-pi-item]')?.parentElement;
      const quantity = row.querySelector<HTMLElement>('[data-pi-quantity]')?.parentElement;
      const amount = row.querySelector<HTMLElement>('[data-pi-amount]')?.parentElement;
      row.querySelectorAll<HTMLElement>('[data-token-kind]').forEach(token => replaceToken(token, record, index + 1));
      if (item && !item.textContent?.trim()) item.textContent = String(index + 1);
      const units = parseNumber(quantity?.textContent);
      const value = parseNumber(amount?.textContent);
      if (units !== undefined) quantities.push(units);
      if (value !== undefined) amountsInCents.push(Math.round(value * 100));
      line.before(row);
    });
    if (details.length) line.remove();
    else line.querySelectorAll('[data-token-kind]').forEach(token => token.remove());
  }
  const currency = root.querySelector<HTMLElement>('[data-field-aliases="币种|Currency"]')?.parentElement;
  const totalQuantity = details.length && quantities.length === details.length
    ? String(Number(quantities.reduce((sum, value) => sum + value, 0).toFixed(8))) : '';
  const totalAmount = details.length && amountsInCents.length === details.length
    ? (amountsInCents.reduce((sum, value) => sum + value, 0) / 100).toFixed(2) : '';
  root.querySelectorAll<HTMLElement>('[data-pi-total]').forEach(token => {
    const total = token.dataset.piTotal;
    if (total === 'quantity') token.replaceWith(totalQuantity);
    else if (total === 'amount') token.replaceWith(totalAmount);
  });
  const words = root.querySelector<HTMLElement>('[data-pi-total="words"]');
  words?.removeAttribute('data-token-kind');
  root.querySelectorAll<HTMLElement>('[data-token-kind]').forEach(token => {
    if (token.hasAttribute('data-pi-number') || token.dataset.fieldAliases?.split('|').includes('HT-PI/发票号')) {
      token.replaceWith(invoiceNumber);
    } else {
      replaceToken(token, header, 1);
    }
  });
  words?.replaceWith(formatAmountWords(totalAmount, currency?.textContent?.trim() || ''));
  return root.innerHTML;
};
