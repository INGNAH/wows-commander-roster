import ExcelJS from 'exceljs';
import { CATEGORY_BY_EXCEL_LABEL, CLASS_BY_EXCEL_LABEL, SHIP_CLASSES, SHIP_NATIONS } from '@shared/constants';
import type { AuditUpdatedRecord, AuditUnmatchedRecord, Captain, PortAuditData, PortSeedData, RosterShip, ExcelMergePreview } from '../types/domain';
import type { ShipClass, ShipNation } from '@shared/types';

const classOrder = SHIP_CLASSES.map(x => x.id);
const classHeaders = SHIP_CLASSES.map(x => x.excelLabel);
const nationByLabel = Object.fromEntries(SHIP_NATIONS.map(n => [n.label, n.id])) as Record<string, ShipNation>;
const ranks: Record<string, Captain['rank']> = { '传奇':'legendary','老练':'seasoned','二次元/联动':'collab','普通':'normal' };
const tierMap: Record<string, number> = { '⭐(XI)':11,'★':11,'XI':11,'X':10,'IX':9,'VIII':8,'VII':7,'VI':6,'V':5,'IV':4,'III':3,'II':2,'I':1 };
const norm = (v: ExcelJS.CellValue | undefined) => v == null ? '' : typeof v === 'object' && 'text' in v ? String(v.text).trim() : String(v).trim();
const slug = (v: string) => v.trim().replace(/[^\w\u4e00-\u9fff]+/g,'_').replace(/^_+|_+$/g,'').toLowerCase() || 'item';
const defaults = () => Object.fromEntries(classOrder.map(c => [c, { label:'', skillIds:[] as string[] }])) as Captain['builds'];
const stripTier = (v: string) => v.replace(/^(⭐\(XI\)|⭐|★|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\s*/,'').trim();

export async function parseWorkbookFromExcel(buffer: ArrayBuffer | Uint8Array): Promise<PortSeedData> {
  const wb = new ExcelJS.Workbook(); const bytes = buffer instanceof Uint8Array ? new Uint8Array(buffer) : new Uint8Array(buffer); await wb.xlsx.load(bytes as never);
  const captains: Record<string,Captain> = {}, ships: Record<string,RosterShip> = {};
  const capLookup = new Map<string,string[]>(), dualNames = new Map<string,string>();
  for (const n of SHIP_NATIONS) {
    const ws = wb.getWorksheet(n.label); if (!ws) continue;
    let capHead = 0, shipHead = 0;
    ws.eachRow((row, rn) => { const a=norm(row.getCell(1).value); if (a==='舰长名称') capHead=rn; if(a==='战舰名称') shipHead=rn; });
    if (!capHead || !shipHead) continue;
    const duplicates = new Map<string,number>();
    for (let r=capHead+1;r<shipHead-2;r++) {
      const rawVal=ws.getCell(r,1).value; if(rawVal==null || !String(rawVal).trim()) continue;
      const raw=String(rawVal), display=n.id==='spain'&&raw==='★ Pascual ' ? '★ Pascual Cervera y Topete' : raw.trim();
      const lvl=ws.getCell(r,2).value, level=typeof lvl==='number'?Math.floor(lvl):null;
      const rank=ranks[norm(ws.getCell(r,3).value)] ?? 'normal', note=norm(ws.getCell(r,11).value), rawBound=norm(ws.getCell(r,4).value);
      const builds=defaults(); classOrder.forEach((c,i)=>builds[c].label=norm(ws.getCell(r,6+i).value));
      const dual=note.includes('日本/泛亚通用');
      if(dual&&dualNames.has(display)) {
        const id=dualNames.get(display)!, existing=captains[id]; if(!existing.nations.includes(n.id))existing.nations.push(n.id);
        if(existing.level==null || level!=null&&level>existing.level)existing.level=level;
        for(const c of classOrder)if(!existing.builds[c].label)existing.builds[c].label=builds[c].label;
        if(note.length>existing.note.length)existing.note=note; existing.rawBoundShipText ||= rawBound;
        capLookup.set(`${n.id}|${raw}`, [...(capLookup.get(`${n.id}|${raw}`)??[]),id]); continue;
      }
      const count=(duplicates.get(display)??0)+1; duplicates.set(display,count);
      const id=`cap_${n.id}_${slug(display)}_${count}`;
      const c:Captain={id,name:display,nations:dual?['pan_asia','japan']:[n.id],level,rank,boundSilverShipId:null,builds,priorityWeight:({legendary:1000,seasoned:700,collab:400,normal:200}[rank] as number)+(level??0)*10,pinned:rank==='legendary',note};
      if(raw!==display)c.excelName=raw; if(rawBound)c.rawBoundShipText=rawBound;
      if(dual)dualNames.set(display,id); captains[id]=c; capLookup.set(`${n.id}|${raw}`,[...(capLookup.get(`${n.id}|${raw}`)??[]),id]);
    }
    const shipCounts=new Map<string,number>(), silver=new Map<string,string>();
    for(let r=shipHead+1;r<=ws.rowCount;r++) {
      const name=norm(ws.getCell(r,1).value); if(!name)continue;
      const tier=tierMap[norm(ws.getCell(r,2).value)]??10;
      const type=CLASS_BY_EXCEL_LABEL[norm(ws.getCell(r,3).value)] as ShipClass|undefined; if(!type)continue;
      const rawCap=ws.getCell(r,4).value, category=CATEGORY_BY_EXCEL_LABEL[norm(ws.getCell(r,6).value)]??'silver';
      const count=(shipCounts.get(name)??0)+1;shipCounts.set(name,count);const id=`ship_${n.id}_${slug(name)}${count>1?`_${count}`:''}`;
      let assignedCaptainId:string|null=null;
      if(rawCap!=null&&String(rawCap).trim()) {const rawName=String(rawCap);assignedCaptainId=capLookup.get(`${n.id}|${rawName}`)?.[0]??capLookup.get(`${n.id}|${rawName.trim()}`)?.[0]??Object.values(captains).find(c=>c.nations.includes(n.id)&&(c.name===rawName.trim()||(c.excelName??'')===rawName))?.id??null;}
      const s:RosterShip={id,nation:n.id,name,tier,type,category,assignedCaptainId,role:norm(ws.getCell(r,8).value),upgradeNote:norm(ws.getCell(r,9).value),frequency:(['高频','常规','收藏'].includes(norm(ws.getCell(r,10).value))?norm(ws.getCell(r,10).value):'') as RosterShip['frequency'],note:norm(ws.getCell(r,11).value)};
      ships[id]=s;if(category==='silver')silver.set(name,id);
    }
    for(const c of Object.values(captains))if(c.nations.includes(n.id)&&c.rawBoundShipText&&!c.boundSilverShipId){const target=stripTier(c.rawBoundShipText);if(silver.has(target))c.boundSilverShipId=silver.get(target)!;}
  }
  const audit:PortAuditData={sourceTimestamp:'',summaryLines:[],unmatchedRecords:[],updatedRecords:[]};
  const aws=wb.getWorksheet('导入核对'); if(aws){const title=norm(aws.getCell(1,1).value);audit.sourceTimestamp=title.match(/\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/)?.[0]??'';audit.summaryLines=[2,3,4,5,6].map(r=>norm(aws.getCell(r,1).value)).filter(Boolean);let mode='';for(let r=7;r<=aws.rowCount;r++){const a=norm(aws.getCell(r,1).value),b=norm(aws.getCell(r,2).value),i=norm(aws.getCell(r,9).value);if(a==='系别'&&i==='未录入原因'){mode='unmatched';continue;}if(a==='系别'&&i==='变更字段'){mode='updated';continue;}if(!a||a.startsWith('已匹配的旧记录'))continue;const common={nationLabel:a,nation:nationByLabel[a],oldName:b,oldTier:norm(aws.getCell(r,3).value),oldCategory:norm(aws.getCell(r,4).value),oldClass:norm(aws.getCell(r,5).value),oldCaptain:norm(aws.getCell(r,6).value)};if(mode==='unmatched')audit.unmatchedRecords.push({...common,id:`audit_unmatched_${audit.unmatchedRecords.length+1}`,oldRole:norm(aws.getCell(r,7).value),oldNote:norm(aws.getCell(r,8).value),reason:i,resolved:false} as AuditUnmatchedRecord);if(mode==='updated')audit.updatedRecords.push({...common,id:`audit_updated_${audit.updatedRecords.length+1}`,clientName:norm(aws.getCell(r,7).value),newTierCategory:norm(aws.getCell(r,8).value),changedFields:i} as AuditUpdatedRecord);}}
  const overview=wb.getWorksheet('总览'), portUpdatedAt=norm(overview?.getCell(2,1).value).match(/\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/)?.[0]??'';
  return {schemaVersion:1,generatedAt:new Date().toISOString(),sourceFile:'舰长表格-亚服港口_new.xlsx',portUpdatedAt,captains,ships,presets:[],audit};
}

export function computeExcelMergePreview(current:{captains:Record<string,Captain>;ships:Record<string,RosterShip>}, imported:PortSeedData):ExcelMergePreview {
  const addedShips:RosterShip[]=[],updatedShips:ExcelMergePreview['updatedShips']=[],removedShips:RosterShip[]=[];
  const key=(s:RosterShip)=>`${s.nation}|${s.name}`;const oldShipMap=new Map(Object.values(current.ships).map(s=>[key(s),s])),newShipMap=new Map(Object.values(imported.ships).map(s=>[key(s),s]));
  for(const [k,after]of newShipMap){const before=oldShipMap.get(k);if(!before)addedShips.push(after);else{const fields=(['tier','type','category','role','upgradeNote','frequency','note'] as const).filter(f=>before[f]!==after[f]);if(fields.length)updatedShips.push({before,after:{...after,id:before.id,desiredBuildTag:before.desiredBuildTag,lockedAssignment:before.lockedAssignment},changedFields:[...fields]});}}
  for(const [k,s]of oldShipMap)if(!newShipMap.has(k))removedShips.push(s);
  const addedCaptains:Captain[]=[],updatedCaptains:ExcelMergePreview['updatedCaptains']=[];const oldCaps=Object.values(current.captains),used=new Set<string>();
  for(const cap of Object.values(imported.captains)){const found=oldCaps.find(c=>!used.has(c.id)&&c.name===cap.name&&c.nations.some(n=>cap.nations.includes(n))||!used.has(c.id)&&!!cap.excelName&&(c.excelName??c.name)===(cap.excelName??cap.name)&&c.nations.some(n=>cap.nations.includes(n)));if(!found){addedCaptains.push(cap);continue;}used.add(found.id);const fields=(['level','rank','boundSilverShipId','note'] as const).filter(f=>found[f]!==cap[f]);if(fields.length)updatedCaptains.push({before:found,after:{...cap,id:found.id,builds:found.builds,priorityWeight:found.priorityWeight,pinned:found.pinned},changedFields:[...fields]});}
  return{addedShips,updatedShips,removedShips,addedCaptains,updatedCaptains,parsedAudit:imported.audit};
}

export function applyExcelMerge(current:{captains:Record<string,Captain>;ships:Record<string,RosterShip>;audit:PortAuditData},preview:ExcelMergePreview,options:{applyAdded?:boolean;applyUpdated?:boolean;applyRemoved?:boolean;mergeCaptains?:boolean}) {
  const captains={...current.captains},ships={...current.ships};
  if(options.applyAdded!==false){for(const s of preview.addedShips)ships[s.id]=s;if(options.mergeCaptains!==false)for(const c of preview.addedCaptains)captains[c.id]=c;}
  if(options.applyUpdated!==false){for(const x of preview.updatedShips)ships[x.before.id]={...x.after,id:x.before.id,desiredBuildTag:x.before.desiredBuildTag,lockedAssignment:x.before.lockedAssignment};if(options.mergeCaptains!==false)for(const x of preview.updatedCaptains)captains[x.before.id]={...x.after,id:x.before.id,builds:x.before.builds,priorityWeight:x.before.priorityWeight,pinned:x.before.pinned};}
  if(options.applyRemoved)for(const s of preview.removedShips)delete ships[s.id];
  return{captains,ships,audit:preview.parsedAudit??current.audit};
}

export async function exportWorkbookToExcel(data:{captains:Record<string,Captain>;ships:Record<string,RosterShip>;audit:PortAuditData;portUpdatedAt?:string}):Promise<ArrayBuffer>{
  const wb=new ExcelJS.Workbook();wb.creator='PORTALIS // Commander Roster';
  const tierLabels: Record<number,string>={7:'VII',8:'VIII',9:'IX',10:'X',11:'⭐(XI)'};
  const boundTierLabels: Record<number,string>={7:'VII',8:'VIII',9:'IX',10:'X',11:'⭐'};
  const rankLabels: Record<Captain['rank'],string>={legendary:'传奇',seasoned:'老练',collab:'二次元/联动',normal:'普通'};
  const catLabels: Record<RosterShip['category'],string>={silver:'银币船',premium:'金币船',special:'特种船'};
  const overview=wb.addWorksheet('总览');
  overview.addRows([
    ['战舰世界 · 全系舰长共用总览 (PORTALIS)'],
    [`亚服港口更新时间：${data.portUpdatedAt??''}。由 PORTALIS // 舰长调度导出。`],
    [],
    ['各系舰长与战舰分配统计'],
    ['#','国家 / 系别','简称','舰长数','战舰数','已分配','分配率','★传奇 / ☆老练舰长'],
  ]);
  const navy='DCE8F1';
  const styleHeader=(ws:ExcelJS.Worksheet,headerRow:number)=>{ws.getRow(headerRow).eachCell(c=>{c.fill={type:'pattern',pattern:'solid',fgColor:{argb:`FF${navy}`}};c.font={bold:true,color:{argb:'FF23394D'}};});};
  let nationIdx=0;
  for(const n of SHIP_NATIONS){
    nationIdx+=1;
    const ws=wb.addWorksheet(n.label);
    const caps=Object.values(data.captains).filter(c=>c.nations.includes(n.id));
    const nationShips=Object.values(data.ships).filter(s=>s.nation===n.id);
    ws.addRow([`${n.label} (${n.excelCode}) · 舰长共用与战舰分配`]);
    ws.addRow(['PORTALIS // 舰长调度导出，兼容原亚服港口 11 列格式。']);
    ws.addRow([]);
    ws.addRow(['舰长总表 · ★传奇 → ☆老练 → ✦二次元/联动 → 普通']);
    ws.addRow(['舰长名称','等级','类型','绑定银币船','分配数',...classHeaders,'备注']);
    const capStart=6;
    const capEnd=Math.max(capStart, capStart+caps.length-1);
    const shipHeaderRow=capEnd+4;
    const shipStart=shipHeaderRow+1;
    const shipEnd=Math.max(shipStart, shipStart+nationShips.length-1);
    for(let i=0;i<caps.length;i++){
      const c=caps[i];
      const rowNum=capStart+i;
      const boundShip=c.boundSilverShipId?data.ships[c.boundSilverShipId]:undefined;
      const boundText=boundShip&&boundShip.nation===n.id ? `${boundTierLabels[boundShip.tier]??boundShip.tier} ${boundShip.name}` : (c.rawBoundShipText??'');
      ws.addRow([
        c.excelName??c.name,
        c.level??null,
        rankLabels[c.rank],
        boundText,
        {formula:`IF(A${rowNum}="","",COUNTIF($D$${shipStart}:$D$${shipEnd},A${rowNum}))`},
        ...classOrder.map(t=>c.builds[t].label),
        c.note,
      ]);
    }
    while(ws.rowCount<shipHeaderRow-2) ws.addRow([]);
    ws.addRow([]);
    ws.addRow([`在港战舰清单 · ${n.label}`]);
    ws.addRow(['战舰名称','等级','舰种','分配舰长','舰长等级','属性','对应加点','玩法定位','特色配件','常用度','备注']);
    for(let i=0;i<nationShips.length;i++){
      const s=nationShips[i];
      const rowNum=shipStart+i;
      const cap=s.assignedCaptainId?data.captains[s.assignedCaptainId]:undefined;
      ws.addRow([
        s.name,
        tierLabels[s.tier]??String(s.tier),
        SHIP_CLASSES.find(c=>c.id===s.type)?.excelLabel??s.type,
        cap?.excelName??cap?.name??'',
        {formula:`IF(D${rowNum}="","",IFERROR(INDEX($B$${capStart}:$B$${capEnd},MATCH(D${rowNum},$A$${capStart}:$A$${capEnd},0)),""))`,result:cap?.level??''},
        catLabels[s.category],
        {formula:`IF(D${rowNum}="","",IFERROR(INDEX($F$${capStart}:$J$${capEnd},MATCH(D${rowNum},$A$${capStart}:$A$${capEnd},0),IF(C${rowNum}="战列舰(BB)",1,IF(C${rowNum}="巡洋舰(CA/CL)",2,IF(C${rowNum}="驱逐舰(DD)",3,IF(C${rowNum}="航空母舰(CV)",4,5)))))&"",""))`,result:cap?cap.builds[s.type].label:''},
        s.role,
        s.upgradeNote,
        s.frequency,
        s.note,
      ]);
    }
    styleHeader(ws,5);
    styleHeader(ws,shipHeaderRow);
    ws.views=[{state:'frozen',ySplit:5}];
    ws.columns=[{width:24},{width:9},{width:14},{width:22},{width:10},{width:14},{width:16},{width:14},{width:14},{width:10},{width:28}];
    const featured=caps.filter(c=>c.rank==='legendary'||c.rank==='seasoned').map(c=>c.level!=null?`${c.name}(${c.level})`:c.name).join(' / ');
    const ovRow=5+nationIdx;
    overview.addRow([
      nationIdx,
      {text:n.label,hyperlink:`#'${n.label}'!A1`},
      n.excelCode,
      {formula:`COUNTA('${n.label}'!A${capStart}:A${capEnd})`,result:caps.length},
      {formula:`COUNTA('${n.label}'!A${shipStart}:A${shipEnd})`,result:nationShips.length},
      {formula:`COUNTA('${n.label}'!D${shipStart}:D${shipEnd})`,result:nationShips.filter(s=>s.assignedCaptainId).length},
      {formula:`IF(E${ovRow}=0,0,F${ovRow}/E${ovRow})`},
      featured,
    ]);
  }
  const totalRow=5+nationIdx+1;
  overview.addRow(['合计','全系总计',`${nationIdx} 系`,{formula:`SUM(D6:D${totalRow-1})`},{formula:`SUM(E6:E${totalRow-1})`},{formula:`SUM(F6:F${totalRow-1})`},{formula:`IF(E${totalRow}=0,0,F${totalRow}/E${totalRow})`},'']);
  styleHeader(overview,5);
  overview.columns=[{width:6},{width:14},{width:8},{width:10},{width:10},{width:10},{width:10},{width:64}];
  overview.views=[{state:'frozen',ySplit:5}];
  const audit=wb.addWorksheet('导入核对');
  audit.addRow([`港口导入核对 · 亚服 · ${data.audit.sourceTimestamp}`]);
  for(const l of data.audit.summaryLines)audit.addRow([l]);
  audit.addRow(['系别','原舰名','原等级','原属性','原舰种','原分配舰长','原定位','原备注','未录入原因']);
  const unmatchedHeader=audit.rowCount;
  for(const r of data.audit.unmatchedRecords)audit.addRow([r.nationLabel,r.oldName,r.oldTier,r.oldCategory,r.oldClass,r.oldCaptain,r.oldRole,r.oldNote,r.reason]);
  audit.addRow([]);
  audit.addRow(['已匹配的旧记录更新明细']);
  audit.addRow(['系别','原舰名','原等级','原属性','原舰种','原分配舰长','客户端舰名','现等级及属性','变更字段']);
  const updatedHeader=audit.rowCount;
  for(const r of data.audit.updatedRecords)audit.addRow([r.nationLabel,r.oldName,r.oldTier,r.oldCategory,r.oldClass,r.oldCaptain,r.clientName,r.newTierCategory,r.changedFields]);
  styleHeader(audit,unmatchedHeader);
  styleHeader(audit,updatedHeader);
  audit.columns=[{width:10},{width:22},{width:10},{width:10},{width:15},{width:24},{width:22},{width:16},{width:32}];
  const buf=await wb.xlsx.writeBuffer();return new Uint8Array(buf).slice().buffer as ArrayBuffer;
}
