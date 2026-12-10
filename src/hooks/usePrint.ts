import { isPiTemplate, renderPi } from '../piPrint';
import { formatAmountWords } from '../amountWords';
import { computed, ref } from 'vue';
import type { FieldMetaLite, ImageFit, LinkedFieldGroup, Orientation, OutputMode, PrintCell, PrintRow, PrintTemplate } from '../types';

const TEMPLATE_KEY = 'xii_print_templates_v1';
const LEGACY_TEMPLATE_KEY = 'easy_print_templates_v4';
const FIELD_ATTACHMENT = 17;
const FIELD_SINGLE_LINK = 18;
const FIELD_DUPLEX_LINK = 21;
type SdkModule = typeof import('@lark-base-open/js-sdk');

const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const defaultDocument = () => '<h2 style="text-align:center">在这里开始设计你的模板</h2><p style="text-align:center;color:#8a94a6">从左侧点击字段，把它插入到页面中</p><p><br></p>';

const usePrint = () => {
  const sdk = ref<SdkModule | null>(null);
  const tableId = ref('');
  const viewId = ref('');
  const tableName = ref('当前数据表');
  const fieldList = ref<FieldMetaLite[]>([]);
  const linkedGroups = ref<Record<string, LinkedFieldGroup>>({});
  const rows = ref<PrintRow[]>([]);
  const outsourcingHeader = ref<PrintRow>();
  const piHeader = ref<PrintRow>();
  const getPiNumber = (header?: PrintRow) => ['发票号', 'HT-PI/发票号', 'PI编号', 'PI No.']
    .map(name => fieldList.value.find(field => field.name.trim() === name))
    .map(field => field && header?.values[field.id]?.text.trim())
    .find(Boolean) || '';
  const piNumber = computed(() => getPiNumber(piHeader.value));
  const outsourcingSelected = ref(false);
  const outsourcingNumber = (row: PrintRow) => ['加工单', '加工单号', '合同编号', '委外单号']
    .map(name => fieldList.value.find(field => field.name.trim() === name))
    .map(field => field && row.values[field.id]?.text.trim())
    .find(Boolean);
  const templates = ref<PrintTemplate[]>([]);
  const selectedTemplateId = ref('');
  const templateName = ref('未命名模板');
  const editorHtml = ref(defaultDocument());
  const orientation = ref<Orientation>('portrait');
  const outputMode = ref<OutputMode>('one-per-record');
  const imageWidthMm = ref(28);
  const imageHeightMm = ref(22);
  const imageFit = ref<ImageFit>('contain');
  const printScope = ref<'visible' | 'selected'>('selected');
  const loading = ref(false);
  const connectionReady = ref(false);
  const errorMessage = ref('');
  const automaticOrderNumber = ref('');
  let orderNumberSelectionKey = '';
  let selectionRefreshTimer: ReturnType<typeof setTimeout> | undefined;
  let stopSelectionListener: (() => void) | undefined;
  let refreshPromise: Promise<boolean> | null = null;
  const linkedNames = new Map<string, Promise<string>>();

  const wait = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));

  const generateOrderNumber = () => {
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part, index) => index ? String(part).padStart(2, '0') : String(part)).join('');
    const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(part => String(part).padStart(2, '0')).join('');
    return `CG-${date}-${time}`;
  };

  const isLinkField = (field: FieldMetaLite) => field.type === FIELD_SINGLE_LINK || field.type === FIELD_DUPLEX_LINK;
  const isMultiLink = (field: FieldMetaLite) => isLinkField(field) && Boolean(field.property?.multiple);

  const notify = (message: string, type: 'success' | 'warning' | 'error' = 'success') => {
    const toastType = sdk.value?.ToastType?.[type] ?? sdk.value?.ToastType?.success;
    try { sdk.value?.bitable.ui.showToast({ toastType, message }); } catch { /* outside Feishu */ }
  };

  const getCurrentContext = async () => {
    if (!sdk.value) throw new Error('飞书 SDK 尚未加载');
    let selection = await sdk.value.bitable.base.getSelection().catch(() => ({
      baseId: null, tableId: null, viewId: null, fieldId: null, recordId: null,
    }));
    const table = selection.tableId
      ? await sdk.value.bitable.base.getTableById(selection.tableId)
      : await sdk.value.bitable.base.getActiveTable();
    const view = selection.viewId
      ? await table.getViewById(selection.viewId).catch(() => table.getActiveView())
      : await table.getActiveView();
    selection = { ...selection, tableId: selection.tableId || table.id, viewId: selection.viewId || view.id };
    return { selection, table, view };
  };

  const getCurrentFields = async (table: any, view: any) => {
    let viewError: unknown;
    try {
      const fields = await view.getFieldMetaList() as FieldMetaLite[];
      if (fields.length) return fields;
    } catch (error) { viewError = error; }
    try {
      const fields = await table.getFieldMetaList() as FieldMetaLite[];
      if (fields.length) return fields;
    } catch (error) {
      throw viewError || error;
    }
    return [];
  };

  const connectCurrentContext = async () => {
    const { selection, table, view } = await getCurrentContext();
    const fields = await getCurrentFields(table, view);
    if (!fields.length) throw new Error('当前数据表没有可读取的字段，请确认已授予插件读取权限');
    tableId.value = selection.tableId || table.id;
    viewId.value = selection.viewId || view.id;
    try { tableName.value = await table.getName(); } catch { tableName.value = '当前数据表'; }
    fieldList.value = fields;
    connectionReady.value = true;
    errorMessage.value = '';
    return { selection, table, view };
  };

  const refreshFields = async () => {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      loading.value = true;
      errorMessage.value = '';
      let lastError: unknown;
      try {
        if (!sdk.value) sdk.value = await import('@lark-base-open/js-sdk');
        for (const delay of [0, 350, 900, 1800]) {
          if (delay) await wait(delay);
          try {
            await connectCurrentContext();
            return true;
          } catch (error) { lastError = error; }
        }
        throw lastError || new Error('未连接到飞书多维表格');
      } catch (error) {
        connectionReady.value = false;
        errorMessage.value = error instanceof Error ? error.message : '未连接到飞书多维表格';
        return false;
      } finally {
        loading.value = false;
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  };

  const watchContextChanges = () => {
    if (!sdk.value || stopSelectionListener) return;
    stopSelectionListener = sdk.value.bitable.base.onSelectionChange(() => {
      if (selectionRefreshTimer) clearTimeout(selectionRefreshTimer);
      selectionRefreshTimer = setTimeout(async () => {
        try {
          const { selection, table, view } = await getCurrentContext();
          const nextTableId = selection.tableId || table.id;
          const nextViewId = selection.viewId || view.id;
          if (nextTableId !== tableId.value || nextViewId !== viewId.value) await refreshFields();
        } catch { /* the manual retry remains available */ }
      }, 180);
    });
  };

  const readSavedTemplates = async () => {
    let saved: unknown;
    try { saved = await sdk.value?.bitable.bridge.getData<PrintTemplate[]>(TEMPLATE_KEY); } catch { /* fallback */ }
    if (!Array.isArray(saved)) {
      try { saved = await sdk.value?.bitable.bridge.getData<PrintTemplate[]>(LEGACY_TEMPLATE_KEY); } catch { /* migration fallback */ }
    }
    if (!Array.isArray(saved)) {
      try { saved = JSON.parse(localStorage.getItem(TEMPLATE_KEY) || localStorage.getItem(LEGACY_TEMPLATE_KEY) || '[]'); } catch { saved = []; }
    }
    templates.value = Array.isArray(saved) ? saved.filter(item => item && typeof item === 'object') as PrintTemplate[] : [];
  };

  const persistTemplates = async () => {
    localStorage.setItem(TEMPLATE_KEY, JSON.stringify(templates.value));
    try { await sdk.value?.bitable.bridge.setData(TEMPLATE_KEY, templates.value); } catch { /* local copy remains */ }
  };

  const getCell = async (table: any, field: FieldMetaLite, recordId: string): Promise<PrintCell> => {
    try {
      if (field.type === FIELD_ATTACHMENT) {
        const raw = await table.getCellValue(field.id, recordId);
        const tokens = Array.isArray(raw) ? raw.map((item: { token?: string }) => item?.token).filter(Boolean) as string[] : [];
        const images = tokens.length ? await table.getCellAttachmentUrls(tokens, field.id, recordId) : [];
        return { text: '', images };
      }
      if (isLinkField(field)) {
        const raw = await table.getCellValue(field.id, recordId).catch(() => null) as {
          text?: string; tableId?: string; table_id?: string; recordIds?: string[]; record_ids?: string[];
        } | null;
        const recordIds = [...new Set(raw?.recordIds?.length ? raw.recordIds : raw?.record_ids || [])];
        const text = raw?.text?.trim() || await table.getCellString(field.id, recordId).catch(() => '');
        const linkedTableId = raw?.tableId || raw?.table_id || field.property?.tableId;
        const supplier = /^(供应商|供应商名称|厂商名称|厂商|受托方(?:[（(]加工厂[）)])?|加工厂|外发厂)$/.test(field.name.trim());
        if (!recordIds.length || !linkedTableId || !sdk.value || (text && (recordIds.length === 1 || !supplier))) return { text, recordIds };

        const recordNames = await Promise.all(recordIds.map(id => {
          const key = `${linkedTableId}:${id}`;
          if (!linkedNames.has(key)) {
            linkedNames.set(key, (async () => {
              const target = await sdk.value!.bitable.base.getTableById(linkedTableId);
              const primary = (await target.getFieldMetaList()).find(meta => 'isPrimary' in meta && meta.isPrimary);
              return primary ? await target.getCellString(primary.id, id) : '';
            })().catch(() => ''));
          }
          return linkedNames.get(key)!;
        }));
        return { text: text || recordNames.filter(Boolean).join('、'), recordIds, recordNames };
      }
      const text = await table.getCellString(field.id, recordId).catch(() => '');
      if (!text && field.type === 1005) {
        const raw = await table.getCellValue(field.id, recordId);
        return { text: typeof raw === 'string' ? raw : String(raw?.value ?? '') };
      }
      return { text };
    } catch { return { text: '' }; }
  };

  const loadLinkedFields = async (field: FieldMetaLite) => {
    if (!isLinkField(field) || linkedGroups.value[field.id]?.fields.length) return;
    const targetId = field.property?.tableId;
    if (!targetId || !sdk.value) return;
    linkedGroups.value = { ...linkedGroups.value, [field.id]: { parent: field, fields: [], tableName: '关联数据表', loading: true } };
    try {
      const table = await sdk.value.bitable.base.getTableById(targetId);
      const [name, fields] = await Promise.all([table.getName(), table.getFieldMetaList()]);
      linkedGroups.value = { ...linkedGroups.value, [field.id]: { parent: field, fields: fields as FieldMetaLite[], tableName: name } };
      if (rows.value.length) await loadRows();
    } catch {
      linkedGroups.value = { ...linkedGroups.value, [field.id]: { parent: field, fields: [], tableName: '无权读取关联表' } };
    }
  };

  const loadRows = async () => {
    if (!sdk.value) return;
    loading.value = true;
    linkedNames.clear();
    errorMessage.value = '';
    outsourcingHeader.value = undefined;
    piHeader.value = undefined;
    outsourcingSelected.value = false;
    try {
      const { selection, table, view } = await getCurrentContext();
      if (!fieldList.value.length || tableId.value !== table.id || viewId.value !== view.id) {
        tableId.value = table.id;
        viewId.value = view.id;
        try { tableName.value = await table.getName(); } catch { tableName.value = '当前数据表'; }
        fieldList.value = await getCurrentFields(table, view);
      }
      const pi = isPiTemplate(editorHtml.value);
      if (pi) fieldList.value = await table.getFieldMetaList() as FieldMetaLite[];
      connectionReady.value = true;
      let recordIds: string[] = [];
      if (pi || printScope.value === 'selected') {
        try {
          const ids = await (view as typeof view & { getSelectedRecordIdList: () => Promise<string[]> }).getSelectedRecordIdList();
          recordIds = Array.isArray(ids) ? [...new Set(ids.filter(id => typeof id === 'string' && id))] : [];
        } catch { recordIds = []; }
        if (!recordIds.length) {
          try {
            if (selection.recordId) recordIds = [selection.recordId];
          } catch { /* no selection */ }
        }
        if (!recordIds.length) notify('请先在多维表格里选中要打印的记录', 'warning');
      } else {
        recordIds = (await view.getVisibleRecordIdList()).filter(Boolean) as string[];
      }

      const nextOrderNumberKey = recordIds.join('|');
      if (!automaticOrderNumber.value || nextOrderNumberKey !== orderNumberSelectionKey) {
        automaticOrderNumber.value = generateOrderNumber();
        orderNumberSelectionKey = nextOrderNumberKey;
      }

      let parentId: string | undefined;
      const outsourcing = editorHtml.value.includes('outsourcing-order-template');
      const grid = view as typeof view & {
        getChildRecordIdList?: (id: string) => Promise<string[] | undefined>;
        getChildRecordIdListByPage?: (params: { parentRecordId: string; pageToken: number; pageSize: number }) =>
          Promise<{ recordIds?: string[]; hasMore?: boolean; pageToken?: number }>;
      };
      const readChildIds = async (selectedId: string) => {
        let children: string[] = [];
        if (grid.getChildRecordIdListByPage) {
          let pageToken = 0;
          const visitedPages = new Set<number>();
          while (!visitedPages.has(pageToken)) {
            visitedPages.add(pageToken);
            const result = await grid.getChildRecordIdListByPage({ parentRecordId: selectedId, pageToken, pageSize: 100 });
            children.push(...(result?.recordIds || []));
            if (!result?.hasMore) break;
            if (result.pageToken == null || visitedPages.has(result.pageToken)) throw new Error('飞书子记录分页未返回完整结果，请重新预览');
            pageToken = result.pageToken;
          }
        }
        if (!children.length) children = (await grid.getChildRecordIdList?.(selectedId)) || [];
        return [...new Set(children)].filter(id => id && id !== selectedId);
      };
      if (pi) {
        if (!recordIds.length) throw new Error('飞书未返回选中记录，请勾选 PI 父记录左侧的复选框');
        const selectionMatches = (groups: Map<string, string[]>) => [...groups.entries()].filter(([id, children]) =>
          children.length && recordIds.every(selected => selected === id || children.includes(selected)));
        const nativeGroups = new Map(await Promise.all(recordIds.map(async id =>
          [id, await readChildIds(id).catch((): string[] => [])] as const)));
        let matches = selectionMatches(nativeGroups);
        if (!matches.length) {
          const parentField = fieldList.value.find(field => field.name.trim() === '父记录' && isLinkField(field));
          if (!parentField) throw new Error('找不到「父记录」关联列，请在订单产品明细中选择 PI 父记录');
          const selectedIds = new Set(recordIds);
          const linkedChildren = new Map<string, string[]>();
          let pageToken = 0;
          const visited = new Set<number>();
          while (!visited.has(pageToken)) {
            visited.add(pageToken);
            const result = await table.getRecordsByPage({ pageToken, pageSize: 100 });
            for (const record of result.records) {
              const value = record.fields[parentField.id];
              const entries = Array.isArray(value) ? value : [value];
              for (const entry of entries) {
                const link = entry as { recordIds?: string[]; record_ids?: string[] } | null;
                for (const id of link?.recordIds || link?.record_ids || []) {
                  if (!selectedIds.has(id) || id === record.recordId) continue;
                  const children = linkedChildren.get(id) || [];
                  children.push(record.recordId);
                  linkedChildren.set(id, children);
                }
              }
            }
            if (!result.hasMore) break;
            if (result.pageToken == null || visited.has(result.pageToken)) throw new Error('未能完整读取产品明细，请重新预览');
            pageToken = result.pageToken;
          }
          matches = selectionMatches(linkedChildren);
        }
        if (matches.length !== 1) {
          throw new Error(recordIds.length === 1 ? '所选记录下没有产品明细，请勾选 PI 父记录' : '选中记录未归到同一条 PI 父记录，请只勾选要打印的父记录');
        }
        const [selectedParent, children] = matches[0];
        parentId = selectedParent;
        recordIds = [...new Set(children)];
      } else if (printScope.value === 'selected' && recordIds.length && outsourcing) {
        outsourcingSelected.value = true;
        if (recordIds.length === 1) {
          const childIds = await readChildIds(recordIds[0]);
          if (childIds.length) {
            parentId = recordIds[0];
            recordIds = childIds;
          }
        } else if (grid.getChildRecordIdListByPage || grid.getChildRecordIdList) {
          const selectedIds = new Set(recordIds);
          const visibleIds = await view.getVisibleRecordIdList();
          const candidates = visibleIds.filter((id): id is string => Boolean(id) && !selectedIds.has(id as string));
          for (let offset = 0; offset < candidates.length && !parentId; offset += 8) {
            const matches = await Promise.all(candidates.slice(offset, offset + 8).map(async id => {
              const children = new Set(await readChildIds(id));
              return recordIds.every(recordId => children.has(recordId)) ? id : undefined;
            }));
            parentId = matches.find(Boolean);
          }
        }
      }

      const readRow = async (recordId: string): Promise<PrintRow> => {
        const values: Record<string, PrintCell> = {};
        const linkedValues: Record<string, Record<string, PrintCell>> = {};
        const linkedRows: PrintRow['linkedRows'] = {};
        await Promise.all(fieldList.value.map(async field => { values[field.id] = await getCell(table, field, recordId); }));
        await Promise.all(Object.values(linkedGroups.value).map(async group => {
          const linkedIds = values[group.parent.id]?.recordIds || [];
          if (!linkedIds.length || !group.parent.property?.tableId) return;
          const linkedTable = await sdk.value!.bitable.base.getTableById(group.parent.property.tableId);
          const detailRows = await Promise.all(linkedIds.map(async linkedId => {
            const childValues: Record<string, PrintCell> = {};
            await Promise.all(group.fields.map(async child => { childValues[child.id] = await getCell(linkedTable, child, linkedId); }));
            return { recordId: linkedId, values: childValues };
          }));
          linkedRows[group.parent.id] = detailRows;
          linkedValues[group.parent.id] = detailRows[0]?.values || {};
        }));
        return { recordId, values, linkedValues, linkedRows };
      };
      const [header, details] = await Promise.all([
        parentId ? readRow(parentId) : undefined,
        Promise.all((parentId || editorHtml.value.includes('purchase-order-template') ? recordIds : recordIds.slice(0, 200)).map(readRow)),
      ]);
      if (pi) {
        if (!getPiNumber(header)) throw new Error('请先填写父记录的「发票号」');
        piHeader.value = header;
      } else {
        if (header && !outsourcingNumber(header)) throw new Error('无法读取父记录的加工单号，请检查「加工单」字段');
        outsourcingHeader.value = header;
      }
      rows.value = details;
    } catch (error) {
      connectionReady.value = false;
      errorMessage.value = error instanceof Error ? error.message : '暂时无法读取当前多维表格';
      rows.value = [];
    } finally { loading.value = false; }
  };

  const init = async () => {
    await readSavedTemplates();
    await refreshFields();
    watchContextChanges();
  };

  const createTemplate = () => {
    selectedTemplateId.value = `template_${Date.now()}`;
    templateName.value = '未命名模板';
    orientation.value = 'portrait';
    outputMode.value = 'one-per-record';
    imageWidthMm.value = 28;
    imageHeightMm.value = 22;
    imageFit.value = 'contain';
    editorHtml.value = defaultDocument();
  };

  const openTemplate = (id: string) => {
    const template = templates.value.find(item => item.id === id);
    if (!template) return false;
    selectedTemplateId.value = template.id;
    templateName.value = template.name;
    orientation.value = template.orientation;
    outputMode.value = template.outputMode || 'one-per-record';
    imageWidthMm.value = template.imageWidthMm || 28;
    imageHeightMm.value = template.imageHeightMm || 22;
    imageFit.value = template.imageFit || 'contain';
    editorHtml.value = template.html;
    return true;
  };

  const saveTemplate = async (name?: string) => {
    const cleanName = (name || templateName.value || '未命名模板').trim();
    const existingIndex = templates.value.findIndex(item => item.id === selectedTemplateId.value);
    const template: PrintTemplate = {
      id: existingIndex >= 0 ? templates.value[existingIndex].id : (selectedTemplateId.value || `template_${Date.now()}`),
      name: cleanName, tableId: tableId.value, tableName: tableName.value, html: editorHtml.value,
      orientation: orientation.value, outputMode: outputMode.value,
      imageWidthMm: imageWidthMm.value, imageHeightMm: imageHeightMm.value, imageFit: imageFit.value,
      updatedAt: Date.now(),
    };
    templates.value = existingIndex >= 0 ? templates.value.map((item, index) => index === existingIndex ? template : item) : [...templates.value, template];
    selectedTemplateId.value = template.id;
    templateName.value = cleanName;
    await persistTemplates();
    notify('模板已保存');
  };

  const deleteTemplate = async (id: string) => {
    templates.value = templates.value.filter(item => item.id !== id);
    await persistTemplates();
    notify('模板已删除');
  };

  const exportTemplates = () => {
    const blob = new Blob([JSON.stringify(templates.value, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `xii打印模板-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const importTemplates = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error('模板文件格式不正确');
      const imported = parsed.filter(item => item?.id && item?.html).map(item => ({ ...item, id: `template_${Date.now()}_${Math.random().toString(16).slice(2)}` }));
      templates.value = [...templates.value, ...imported];
      await persistTemplates();
      notify(`已导入 ${imported.length} 个模板`);
    } catch (error) { notify(error instanceof Error ? error.message : '导入失败', 'error'); }
  };

  const replaceToken = (
    token: HTMLElement,
    row: PrintRow,
    serial: number,
    detailValues?: Record<string, PrintCell>,
    detailParentId?: string,
  ) => {
    const kind = token.dataset.tokenKind;
    if (kind === 'index') { token.replaceWith(String(serial)); return; }
    if (kind === 'date') { token.replaceWith(new Date().toLocaleDateString('zh-CN')); return; }
    if (kind === 'order-number') {
      if (!automaticOrderNumber.value) automaticOrderNumber.value = generateOrderNumber();
      token.replaceWith(automaticOrderNumber.value);
      return;
    }
    if (kind === 'count' || kind === 'uppercase-amount') return;
    if (kind === 'preset-amount-words') {
      const read = (aliases: string[]) => aliases.map(alias => {
        const field = fieldList.value.find(item => item.name.trim().toLowerCase() === alias.toLowerCase());
        return field && row.values[field.id]?.text;
      }).find(value => value?.trim()) || '';
      token.replaceWith(read(['英文金额大写', 'Amount in Words']) || formatAmountWords(
        read(['合计金额', '发票总额', 'Invoice Total', 'Total amount (CNY)']),
        read(['币种', 'Currency']) || 'CNY',
      ));
      return;
    }
    const aliases = token.dataset.fieldAliases?.split('|') || [];
    const normalize = (name: string) => name.trim().toLowerCase().replace(/[:：]$/, '');
    const presetField = kind === 'preset-field'
      ? aliases.map(alias => fieldList.value.find(field => normalize(field.name) === normalize(alias))).find(Boolean)
      : undefined;
    const fieldId = presetField?.id || token.dataset.fieldId || '';
    const parentId = token.dataset.parentId;
    const cell = parentId
      ? (parentId === detailParentId ? detailValues?.[fieldId] : row.linkedValues[parentId]?.[fieldId])
      : row.values[fieldId];
    if (cell?.images?.length) {
      const box = document.createElement('span');
      box.className = 'rendered-images';
      box.style.setProperty('--print-image-width', `${imageWidthMm.value}mm`);
      box.style.setProperty('--print-image-height', `${imageHeightMm.value}mm`);
      box.style.setProperty('--print-image-fit', imageFit.value);
      box.innerHTML = cell.images.map(url => `<img src="${escapeHtml(url)}" alt="" />`).join('');
      token.replaceWith(box);
    } else { token.replaceWith(cell?.text || token.dataset.fieldFallback || ''); }
  };

  const expandLinkedDetailRows = (root: HTMLElement, row: PrintRow) => {
    root.querySelectorAll<HTMLTableRowElement>('tr').forEach(templateRow => {
      const detailToken = templateRow.querySelector<HTMLElement>('[data-parent-id]');
      const parentId = detailToken?.dataset.parentId;
      if (!parentId) return;
      const detailRows = row.linkedRows[parentId] || [];
      detailRows.forEach((detailRow, detailIndex) => {
        const clone = templateRow.cloneNode(true) as HTMLTableRowElement;
        clone.querySelectorAll<HTMLElement>('[data-token-kind]').forEach(token => {
          replaceToken(token, row, detailIndex + 1, detailRow.values, parentId);
        });
        templateRow.before(clone);
      });
      templateRow.remove();
    });
  };

  const logicalColumnIndex = (cell: HTMLTableCellElement) => {
    let index = 0;
    let previous = cell.previousElementSibling as HTMLTableCellElement | null;
    while (previous) {
      index += previous.colSpan || 1;
      previous = previous.previousElementSibling as HTMLTableCellElement | null;
    }
    return index;
  };

  const cellAtLogicalColumn = (row: HTMLTableRowElement, column: number) => {
    let index = 0;
    for (const cell of Array.from(row.cells)) {
      const width = cell.colSpan || 1;
      if (column >= index && column < index + width) return cell;
      index += width;
    }
    return null;
  };

  const parseNumericCell = (cell: HTMLTableCellElement) => {
    const source = (cell.textContent || '').replace(/[，,\s]/g, '');
    const match = source.match(/-?(?:\d+(?:\.\d+)?|\.\d+)/);
    if (!match) return null;
    const value = Number(match[0]);
    if (!Number.isFinite(value)) return null;
    const decimals = match[0].split('.')[1]?.length || 0;
    return { value, decimals, percent: source.includes('%') };
  };

  const replaceColumnSumTokens = (root: HTMLElement) => {
    root.querySelectorAll<HTMLElement>('[data-token-kind="count"]').forEach(token => {
      const totalCell = token.closest('td, th') as HTMLTableCellElement | null;
      const table = totalCell?.closest('table');
      const totalRow = totalCell?.parentElement as HTMLTableRowElement | null;
      if (!totalCell || !table || !totalRow) {
        token.replaceWith('0');
        return;
      }
      const column = logicalColumnIndex(totalCell);
      const markedRows = Array.from(table.querySelectorAll<HTMLTableRowElement>('tr[data-print-record-row="true"]'));
      const sourceRows = markedRows.length
        ? markedRows
        : Array.from(table.rows).filter(row => row !== totalRow && !row.querySelector('[data-token-kind="count"]'));
      const values = sourceRows
        .map(row => cellAtLogicalColumn(row, column))
        .filter((cell): cell is HTMLTableCellElement => Boolean(cell))
        .map(parseNumericCell)
        .filter((value): value is NonNullable<ReturnType<typeof parseNumericCell>> => Boolean(value));
      if (!values.length) {
        token.replaceWith('0');
        return;
      }
      const decimals = Math.min(6, Math.max(...values.map(item => item.decimals)));
      const total = values.reduce((sum, item) => sum + item.value, 0);
      const formatted = total.toLocaleString('zh-CN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
      token.replaceWith(`${formatted}${values.every(item => item.percent) ? '%' : ''}`);
    });
    root.querySelectorAll('[data-print-record-row]').forEach(row => row.removeAttribute('data-print-record-row'));
  };

  const currencyToChineseUppercase = (amount: number) => {
    if (!Number.isFinite(amount)) return '零元整';
    const value = Math.round(Math.abs(amount) * 100);
    if (value === 0) return '零元整';
    const digits = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
    const units = ['分', '角', '元', '拾', '佰', '仟', '万', '拾', '佰', '仟', '亿', '拾', '佰', '仟', '万'];
    let result = '';
    let zeroPending = false;
    String(value).split('').reverse().forEach((character, index) => {
      const digit = Number(character);
      const unit = units[index] || '';
      if (digit === 0) {
        if (index === 2 || index === 6 || index === 10 || index === 14) result = unit + result;
        zeroPending = Boolean(result) && index > 1;
        return;
      }
      result = `${digits[digit]}${unit}${zeroPending ? '零' : ''}${result}`;
      zeroPending = false;
    });
    result = result
      .replace(/零+/g, '零')
      .replace(/零(万|亿)/g, '$1')
      .replace(/亿万/g, '亿')
      .replace(/零元/g, '元')
      .replace(/^元/, '零元');
    if (value % 100 === 0) result += '整';
    return `${amount < 0 ? '负' : ''}${result}`;
  };

  const replaceUppercaseAmountTokens = (root: HTMLElement) => {
    const totalCell = root.querySelector<HTMLElement>('.purchase-detail-table tfoot td');
    const source = (totalCell?.textContent || '').replace(/[，,\s]/g, '');
    const match = source.match(/-?(?:\d+(?:\.\d+)?|\.\d+)/);
    const total = match ? Number(match[0]) : 0;
    root.querySelectorAll<HTMLElement>('[data-token-kind="uppercase-amount"]').forEach(token => {
      token.replaceWith(currencyToChineseUppercase(total));
    });
  };

  const renderRecordHtml = (row: PrintRow, index: number) => {
    const root = document.createElement('div');
    root.innerHTML = editorHtml.value;
    expandLinkedDetailRows(root, row);
    root.querySelectorAll<HTMLElement>('[data-token-kind]').forEach(token => replaceToken(token, row, index + 1));
    replaceColumnSumTokens(root);
    replaceUppercaseAmountTokens(root);
    return root.innerHTML;
  };

  const emptyRow: PrintRow = { recordId: '', values: {}, linkedValues: {}, linkedRows: {} };

  const isDetailTemplate = computed(() => {
    const root = document.createElement('div');
    root.innerHTML = editorHtml.value;
    return Boolean(root.querySelector('table[data-record-layout="detail"], table.detail-table'));
  });

  const renderMergedHtml = (sourceRows = rows.value, orderSuffix = '', useGroupHeader = false) => {
    const root = document.createElement('div');
    root.innerHTML = editorHtml.value;
    const purchase = Boolean(root.querySelector('.purchase-order-template'));
    const remarkField = purchase
      ? fieldList.value.find(field => field.name.trim() === '备注') || fieldList.value.find(field => field.name.trim() === '采购备注')
      : undefined;
    const repeatingRow = root.querySelector<HTMLTableRowElement>('tr[data-record-repeat="true"]')
      || Array.from(root.querySelectorAll<HTMLTableRowElement>('tr')).find(tableRow =>
        Boolean(tableRow.querySelector('[data-token-kind="field"]:not([data-parent-id])')),
      );
    if (repeatingRow) {
      sourceRows.forEach((row, index) => {
        const clone = repeatingRow.cloneNode(true) as HTMLTableRowElement;
        clone.dataset.printRecordRow = 'true';
        if (purchase) {
          const remarkCell = clone.querySelector('[data-variable-label="备注/图片"]');
          if (remarkCell) {
            remarkCell.querySelectorAll<HTMLElement>('[data-token-kind="field"]').forEach(token => {
              const field = fieldList.value.find(item => item.id === token.dataset.fieldId);
              if (field?.type !== FIELD_ATTACHMENT) token.remove();
            });
            const remark = remarkField && row.values[remarkField.id]?.text;
            if (remark?.trim()) remarkCell.prepend(document.createTextNode(remark + ' '));
          }
        }
        clone.querySelectorAll<HTMLElement>('[data-token-kind]').forEach(token => replaceToken(token, row, index + 1));
        repeatingRow.before(clone);
      });
      repeatingRow.remove();
    }
    const firstRow = !useGroupHeader && root.querySelector('.outsourcing-order-template') && outsourcingHeader.value
      ? outsourcingHeader.value
      : sourceRows[0] || emptyRow;
    root.querySelectorAll<HTMLElement>('[data-token-kind]').forEach(token => {
      if (orderSuffix && token.dataset.tokenKind === 'order-number') {
        if (!automaticOrderNumber.value) automaticOrderNumber.value = generateOrderNumber();
        token.replaceWith(automaticOrderNumber.value + orderSuffix);
      } else {
        replaceToken(token, firstRow, 1);
      }
    });
    if (purchase && useGroupHeader) {
      const supplier = fieldList.value.find(field => field.name.trim() === '供应商');
      const supplierCell = root.querySelector('[data-variable-label="厂商名称"]');
      if (supplierCell && supplier) supplierCell.textContent = firstRow.values[supplier.id]?.text || '';
    }
    if (root.querySelector('.outsourcing-order-template') && (outsourcingSelected.value || useGroupHeader)) {
      const orderCell = root.querySelector('[data-variable-label="加工单号"]');
      const header = outsourcingHeader.value;
      const numbers = header ? [outsourcingNumber(header)] : sourceRows.map(outsourcingNumber);
      if (orderCell) orderCell.textContent = [...new Set(numbers.filter(Boolean))].join('、');
    }
    replaceColumnSumTokens(root);
    replaceUppercaseAmountTokens(root);
    return root.innerHTML;
  };

  const renderMergedDetailHtml = () => {
    const sourceRows = rows.value.length ? rows.value : [emptyRow];
    const root = document.createElement('div');
    root.innerHTML = renderRecordHtml(sourceRows[0], 0);
    let anchor = root.querySelector<HTMLTableElement>('table[data-record-layout="detail"], table.detail-table');
    if (!anchor) return root.innerHTML;
    anchor.classList.add('merged-detail-record');

    sourceRows.slice(1).forEach((row, offset) => {
      const rendered = document.createElement('div');
      rendered.innerHTML = renderRecordHtml(row, offset + 1);
      const table = rendered.querySelector<HTMLTableElement>('table[data-record-layout="detail"], table.detail-table');
      if (!table) return;
      table.classList.add('merged-detail-record');
      anchor!.after(table);
      anchor = table;
    });
    return root.innerHTML;
  };

  const previewPages = computed(() => {
    if (isPiTemplate(editorHtml.value)) {
      return piHeader.value ? [renderPi(editorHtml.value, piHeader.value, rows.value, piNumber.value, replaceToken)] : [];
    }
    if (outputMode.value === 'merge-records') {
      return [isDetailTemplate.value ? renderMergedDetailHtml() : renderMergedHtml()];
    }
    return rows.value.length
      ? rows.value.map((row, index) => renderRecordHtml(row, index))
      : [renderRecordHtml(emptyRow, 0)];
  });

  return {
    tableName, fieldList, linkedGroups, rows, templates, selectedTemplateId, templateName, editorHtml, piNumber,
    orientation, outputMode, imageWidthMm, imageHeightMm, imageFit,
    printScope, loading, connectionReady, errorMessage, previewPages, isDetailTemplate, renderMergedHtml,
    init, refreshFields, loadRows, loadLinkedFields, isLinkField, isMultiLink, createTemplate, openTemplate,
    saveTemplate, deleteTemplate, exportTemplates, importTemplates, notify,
  };
};

export default usePrint;
