import { strToU8, zipSync } from 'fflate';

const sheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const officeRel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const escapeXml = (text: string) => text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const styles = `<styleSheet xmlns="${sheetNs}">
  <fonts count="4">
    <font><sz val="10"/><name val="Arial"/></font>
    <font><b/><sz val="10"/><color rgb="FF173D6B"/><name val="Arial"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
    <font><b/><sz val="15"/><color rgb="FF173D6B"/><name val="Arial"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEDF2F8"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF245DA7"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>
    <border>${['left', 'right', 'top', 'bottom'].map(edge => `<${edge} style="thin"><color rgb="FFCBD5E1"/></${edge}>`).join('')}<diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="7">
    ${[[0,0,0,0,'left'], [0,0,1,0,'left'], [1,2,1,0,'left'], [2,3,1,0,'center'], [3,0,0,0,'center'], [0,0,1,2,'right'], [1,2,1,2,'right']]
      .map(([font, fill, border, number, align]) => `<xf xfId="0" fontId="${font}" fillId="${fill}" borderId="${border}" numFmtId="${number}" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="${align}" vertical="center" wrapText="1"/></xf>`).join('')}
  </cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export const buildPurchaseXlsx = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  const template = root.querySelector('.purchase-order-template');
  if (!template) throw new Error('未找到采购单模板');
  const widths = [14, 15, 18, 12, 25, 11, 9, 13, 14, 14, 14, 19];
  const columns = widths.length;
  const rows: string[] = [];
  const merges: string[] = [];
  const address = (column: number, row: number) => `${String.fromCharCode(65 + column)}${row}`;
  const writeRow = (cells: { text: string; span: number; style: number; numeric?: boolean }[], height = 20) => {
    const row = rows.length + 1;
    let column = 0;
    let xml = '';
    for (const { text, span, style, numeric } of cells) {
      const id = address(column, row);
      const value = text.replace(/[,，¥￥\s]/g, '');
      xml += numeric && /^[-+]?\d+(?:\.\d+)?$/.test(value)
        ? `<c r="${id}" s="${style}"><v>${Number(value)}</v></c>`
        : `<c r="${id}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
      if (span > 1) {
        merges.push(`${id}:${address(column + span - 1, row)}`);
        for (let offset = 1; offset < span; offset += 1) xml += `<c r="${address(column + offset, row)}" s="${style}"/>`;
      }
      column += span;
    }
    rows.push(`<row r="${row}" ht="${height}" customHeight="1">${xml}</row>`);
  };
  const textOf = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim() || '';
  for (const child of Array.from(template.children)) {
    if (child.matches('.purchase-company-header')) {
      child.querySelectorAll('h1,h2,p').forEach(node => writeRow([{ text: textOf(node), span: columns, style: node.matches('h1') ? 4 : 0 }]));
    } else if (child instanceof HTMLTableElement) {
      for (const row of Array.from(child.rows)) {
        const details = child.matches('.purchase-detail-table');
        const section = row.parentElement?.tagName;
        const spans = details ? Array.from(row.cells, cell => cell.colSpan)
          : row.cells.length === 2 ? [2, 10]
          : row.cells.length === 4 ? row.cells[1].colSpan === 3 ? [2, 6, 2, 2] : [2, 4, 2, 4]
          : Array.from(row.cells, cell => cell.colSpan * 2);
        const cells = Array.from(row.cells, (cell, index) => {
          const text = textOf(cell);
          const label = cell.dataset.variableLabel || '';
          const numeric = details && (section === 'TFOOT' && cell.tagName === 'TD' && /\d/.test(text)
            || section === 'TBODY' && /^(数量|总价|单价)$/.test(label));
          return { text, span: spans[index], numeric, style: section === 'THEAD' ? 3 : numeric ? section === 'TFOOT' ? 6 : label === '数量' ? 1 : 5 : cell.tagName === 'TH' ? 2 : 1 };
        });
        const longest = Math.max(0, ...cells.map(cell => cell.text.length));
        writeRow(cells, longest > 65 ? Math.max(32, Math.ceil(longest / 75) * 15 + 8) : section === 'THEAD' ? 30 : 20);
      }
    } else if (textOf(child)) {
      writeRow([{ text: textOf(child), span: columns, style: child.matches('.purchase-order-title') ? 4 : 2 }], 24);
    }
  }

  const worksheet = `<worksheet xmlns="${sheetNs}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
    <sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="20"/>
    <cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>
    <sheetData>${rows.join('')}</sheetData>
    <mergeCells count="${merges.length}">${merges.map(ref => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>
    <pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0" footer="0"/>
    <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
  </worksheet>`;
  const relationships = (entries: string) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries}</Relationships>`;
  const relationship = (id: number, type: string, target: string) => `<Relationship Id="rId${id}" Type="${officeRel}/${type}" Target="${target}"/>`;
  const workbook = `<workbook xmlns="${sheetNs}" xmlns:r="${officeRel}"><sheets><sheet name="采购单" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const parts = {
    '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': relationships(relationship(1, 'officeDocument', 'xl/workbook.xml')),
    'xl/workbook.xml': workbook,
    'xl/_rels/workbook.xml.rels': relationships(relationship(1, 'worksheet', 'worksheets/sheet1.xml') + relationship(2, 'styles', 'styles.xml')),
    'xl/worksheets/sheet1.xml': worksheet,
    'xl/styles.xml': styles,
  };
  return zipSync(Object.fromEntries(Object.entries(parts).map(([name, xml]) => [name, strToU8(declaration + xml)])));
};
