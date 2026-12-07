import { strToU8, zipSync } from 'fflate';
import type { Orientation } from './types';

const sheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const officeRel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const escapeXml = (text: string) => text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const styles = `<styleSheet xmlns="${sheetNs}">
  <fonts count="5">
    <font><sz val="8"/><name val="Arial Unicode MS"/></font>
    <font><b/><sz val="9.5"/><color rgb="FF173D6B"/><name val="Arial Unicode MS"/></font>
    <font><b/><sz val="8.5"/><color rgb="FFFFFFFF"/><name val="Arial Unicode MS"/></font>
    <font><b/><sz val="15"/><color rgb="FF173D6B"/><name val="Arial Unicode MS"/></font>
    <font><sz val="9.5"/><name val="Arial Unicode MS"/></font>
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
  <cellXfs count="12">
    ${[[0,0,0,0,'left'], [0,0,1,0,'left'], [1,2,1,0,'left'], [2,3,1,0,'center'], [3,0,0,0,'center'], [0,0,1,2,'right'], [1,2,1,2,'right'], [0,0,1,0,'right'], [0,0,0,0,'center'], [1,2,1,0,'center'], [0,0,1,0,'center'], [0,0,1,0,'center']]
      .map(([font, fill, border, number, align], index) => `<xf xfId="0" fontId="${font === 0 ? 4 : font}" fillId="${fill}" borderId="${border}" numFmtId="${number}" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="${align}" vertical="center" ${[5, 6, 7, 11].includes(index) ? 'wrapText="0" shrinkToFit="1"' : 'wrapText="1"'}/></xf>`).join('')}
  </cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

type AnchoredPicture = { column: number; row: number; x: number; y: number; width: number; height: number; bytes: Uint8Array };

const buildWorksheet = (root: HTMLElement, orientation: Orientation) => {
  const template = root.querySelector<HTMLElement>('.purchase-order-template');
  if (!template) throw new Error('未找到采购单模板');
  const detailHeaders = [...template.querySelectorAll('.purchase-detail-table thead th')];
  const widths = detailHeaders.map(cell => Math.max(2, (cell.getBoundingClientRect().width - 3) / 5.7 * 1.17));
  const columns = widths.length;
  if (!columns) throw new Error('采购单缺少明细表头');
  const rows: string[] = [];
  const merges: string[] = [];
  const pictures: AnchoredPicture[] = [];
  const address = (column: number, row: number) => {
    let label = '';
    for (let value = column + 1; value > 0; value = Math.floor((value - 1) / 26)) {
      label = String.fromCharCode(65 + (value - 1) % 26) + label;
    }
    return label + row;
  };
  const addPictures = (element: Element, row: number, column: number) => {
    const origin = element.getBoundingClientRect();
    for (const image of element.querySelectorAll('img')) {
      if (!image.naturalWidth) continue;
      const box = image.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(box.width * 2);
      canvas.height = Math.ceil(box.height * 2);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      ctx.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
      const data = canvas.toDataURL('image/png').split(',')[1];
      pictures.push({ row, column, x: Math.max(0, box.left - origin.left), y: Math.max(0, box.top - origin.top),
        width: box.width, height: box.height, bytes: Uint8Array.from(atob(data), char => char.charCodeAt(0)) });
    }
  };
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
    rows.push(`<row r="${row}" ht="${Math.ceil(height * 1.13)}" customHeight="1">${xml}</row>`);
  };
  const textOf = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim() || '';
  const measure = document.createElement('canvas').getContext('2d');
  if (measure) measure.font = '12.67px "Arial Unicode MS", sans-serif';
  const wrappedHeight = (text: string, column: number, span: number) => {
    // Excel uses the merged columns' width and its own font metrics for wrapping.
    const available = Math.max(1, widths.slice(column, column + span)
      .reduce((sum, width) => sum + width * 6, 0) * 0.88 - 8);
    let lines = 1;
    let used = 0;
    for (const character of text) {
      const width = measure?.measureText(character).width ?? 13;
      if (character === '\n' || used + width > available) {
        lines += 1;
        used = 0;
      }
      if (character !== '\n') used += width;
    }
    return lines * 13 + 5;
  };
  for (const child of Array.from(template.children)) {
    if (child.matches('.purchase-company-header')) {
      addPictures(child, rows.length, 0);
      const headings = Array.from(child.querySelectorAll('h1,h2,p'));
      const reserve = child.querySelector('img') ? 2 : 0;
      headings.forEach(node => {
        const contact = node.matches('p');
        const text = contact ? textOf(node).replace(/\s*[|｜]\s*(?=TEL\s*[:：])/i, '\n') : textOf(node);
        const cells = [{ text, span: columns - reserve, style: node.matches('h1') ? 4 : 8 }];
        if (reserve) cells.unshift({ text: '', span: reserve, style: 0 });
        writeRow(cells, Math.max(node.matches('h1') ? 25 : 18, contact ? wrappedHeight(text, reserve, columns - reserve) : 0,
          node.getBoundingClientRect().height * .75 + 3));
      });
    } else if (child instanceof HTMLTableElement) {
      for (const row of Array.from(child.rows)) {
        const details = child.matches('.purchase-detail-table');
        const section = row.parentElement?.tagName;
        const spans = details ? Array.from(row.cells, cell => cell.colSpan)
          : row.cells.length === 2 ? [2, 10]
          : row.cells.length === 4 ? row.cells[1].colSpan === 3 ? [2, 6, 2, 2] : [2, 4, 2, 4]
          : Array.from(row.cells, cell => cell.colSpan * 2);
        let column = 0;
        let height = Math.max(14, row.getBoundingClientRect().height * .75);
        const cells = Array.from(row.cells, (cell, index) => {
          addPictures(cell, rows.length, column);
          const text = textOf(cell);
          if (child.matches('.purchase-terms-table, .purchase-confirm-table')) {
            height = Math.max(height, wrappedHeight(text, column, spans[index]));
          }
          column += spans[index];
          const label = cell.dataset.variableLabel || '';
          const numeric = details && (section === 'TFOOT' && cell.tagName === 'TD' && /\d/.test(text)
            || section === 'TBODY' && /^(数量|金额|总价|单价)$/.test(label));
          let style = cell.tagName === 'TH' ? 2 : 1;
          if (section === 'THEAD') style = 3;
          else if (numeric) style = section === 'TFOOT' ? 6 : label === '数量' ? 7 : 5;
          else if (details) style = section === 'TFOOT' ? 9 : /^(下单日期|要求交期|订单类型|生产单号)$/.test(label) ? 11 : 10;
          return { text, span: spans[index], numeric, style };
        });
        writeRow(cells, height);
      }
    } else if (textOf(child)) {
      const style = child.matches('.purchase-order-title') ? 4 : child.matches('.purchase-section-title') ? 9 : 2;
      writeRow([{ text: textOf(child), span: columns, style }], 24);
    }
  }

  const xml = `<worksheet xmlns="${sheetNs}" xmlns:r="${officeRel}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
    <sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="20"/>
    <cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>
    <sheetData>${rows.join('')}</sheetData>
    <mergeCells count="${merges.length}">${merges.map(ref => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>
    <printOptions horizontalCentered="1"/>
    <pageMargins left="0.30" right="0.30" top="0.35" bottom="0.35" header="0" footer="0"/>
    <pageSetup paperSize="9" orientation="${orientation}" fitToWidth="1" fitToHeight="0"/>
    ${pictures.length ? '<drawing r:id="rId1"/>' : ''}
  </worksheet>`;
  return { xml, pictures, printRange: `$A$1:$${address(columns - 1, rows.length).replace(/\d+$/, '')}$${rows.length}` };
};

export const buildPurchaseXlsx = (documents: { name: string; element: HTMLElement }[], orientation: Orientation) => {
  const usedNames = new Set<string>();
  const sheets = documents.map(({ name, element }, index) => {
    const base = name.replace(/[\\/?:*\[\]]/g, '-').trim().replace(/^'+|'+$/g, '') || '供应商';
    let title = base.slice(0, 31).replace(/'+$/g, '');
    for (let i = 2; usedNames.has(title.toLowerCase()); i += 1) {
      const suffix = `-${i}`;
      title = base.slice(0, 31 - suffix.length) + suffix;
    }
    usedNames.add(title.toLowerCase());
    return { title, index: index + 1, ...buildWorksheet(element, orientation) };
  });
  const relationships = (entries: string) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries}</Relationships>`;
  const relationship = (id: number, type: string, target: string) => `<Relationship Id="rId${id}" Type="${officeRel}/${type}" Target="${target}"/>`;
  const workbook = `<workbook xmlns="${sheetNs}" xmlns:r="${officeRel}"><sheets>${sheets.map(sheet =>
    `<sheet name="${escapeXml(sheet.title).replace(/"/g, '&quot;')}" sheetId="${sheet.index}" r:id="rId${sheet.index}"/>`,
  ).join('')}</sheets><definedNames>${sheets.map(sheet =>
    `<definedName name="_xlnm.Print_Area" localSheetId="${sheet.index - 1}">'${escapeXml(sheet.title.replace(/'/g, "''"))}'!${sheet.printRange}</definedName>`,
  ).join('')}</definedNames></workbook>`;
  const drawings: Record<string, Uint8Array> = {};
  const drawingTypes: string[] = [];
  const emu = (pixels: number) => Math.round(pixels * 9525);
  for (const sheet of sheets) {
    if (!sheet.pictures.length) continue;
    const id = sheet.index;
    const put = (path: string, xml: string) => { drawings[path] = strToU8(declaration + xml); };
    const anchors = sheet.pictures.map((picture, index) => {
      const imageId = index + 1;
      drawings[`xl/media/image${id}-${imageId}.png`] = picture.bytes;
      return `<xdr:oneCellAnchor><xdr:from><xdr:col>${picture.column}</xdr:col><xdr:colOff>${emu(picture.x)}</xdr:colOff><xdr:row>${picture.row}</xdr:row><xdr:rowOff>${emu(picture.y)}</xdr:rowOff></xdr:from>
        <xdr:ext cx="${emu(picture.width)}" cy="${emu(picture.height)}"/>
        <xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${imageId}" name="图片 ${imageId}"/><xdr:cNvPicPr/></xdr:nvPicPr>
        <xdr:blipFill><a:blip r:embed="rId${imageId}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
        <xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/>
        </xdr:oneCellAnchor>`;
    }).join('');
    put(`xl/drawings/drawing${id}.xml`, `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${officeRel}">${anchors}</xdr:wsDr>`);
    put(`xl/drawings/_rels/drawing${id}.xml.rels`, relationships(sheet.pictures.map((_, index) => relationship(index + 1, 'image', `../media/image${id}-${index + 1}.png`)).join('')));
    put(`xl/worksheets/_rels/sheet${id}.xml.rels`, relationships(relationship(1, 'drawing', `../drawings/drawing${id}.xml`)));
    drawingTypes.push(`<Override PartName="/xl/drawings/drawing${id}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
  }
  const parts = {
    '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      ${sheets.map(sheet => `<Override PartName="/xl/worksheets/sheet${sheet.index}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}
      ${drawingTypes.join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': relationships(relationship(1, 'officeDocument', 'xl/workbook.xml')),
    'xl/workbook.xml': workbook,
    'xl/_rels/workbook.xml.rels': relationships(sheets.map(sheet => relationship(sheet.index, 'worksheet', `worksheets/sheet${sheet.index}.xml`)).join('')
      + relationship(sheets.length + 1, 'styles', 'styles.xml')),
    ...Object.fromEntries(sheets.map(sheet => [`xl/worksheets/sheet${sheet.index}.xml`, sheet.xml])),
    'xl/styles.xml': styles,
  };
  return zipSync({ ...drawings, ...Object.fromEntries(Object.entries(parts).map(([name, xml]) => [name, strToU8(declaration + xml)])) });
};
