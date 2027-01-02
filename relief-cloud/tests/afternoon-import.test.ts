import {expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import Papa from 'papaparse';
import {prepareImport,today} from '../shared/domain';
import type {ImportRequest} from '../shared/model';

const request=():ImportRequest=>({label:'Petang',effectiveOn:today(),mapping:{},data:{
 teachers:[{sourceId:'A',name:'Guru Contoh A'},{sourceId:'B',name:'Guru Contoh B'}],
 rows:[{guru_id:'A',hari_no:1,waktu:8,masa_mula:'15:50',masa_tamat:'16:20',subjek_label:'BI',kelas_label:'2A'},
       {guru_id:'A',hari_no:2,waktu:8,masa_mula:'16:05',masa_tamat:'16:35',subjek_label:'BI',kelas_label:'2A'},
       {guru_id:'B',hari_no:1,waktu:8,masa_mula:'16:20',masa_tamat:'16:50',subjek_label:'SNS',kelas_label:'2B'}]}});
test('afternoon import preserves actual intervals for the same source period on different days/classes',()=>{
 const result=prepareImport(request(),[],'afternoon-reference');
 expect(result.lessons.map(l=>[l.period,l.start,l.end])).toEqual([[8,950,980],[8,965,995],[8,980,1010]]);
});
test('variable time does not permit duplicate teacher/day/period or real overlaps',()=>{
 const duplicate=request();duplicate.data.rows.push({...duplicate.data.rows[0],masa_mula:'17:00',masa_tamat:'17:30'});
 expect(()=>prepareImport(duplicate,[],'x')).toThrow(/berganda/);
 const overlap=request();overlap.data.rows.push({...overlap.data.rows[0],waktu:9,masa_mula:'16:00',masa_tamat:'16:30'});
 expect(()=>prepareImport(overlap,[],'x')).toThrow(/bertindih/);
});

const csvPath=process.env.RELIEF_TEST_PETANG_CSV;
test.skipIf(!csvPath)('complete exported afternoon CSV preserves all 1363 lesson intervals',()=>{
 const rows=Papa.parse<Record<string,string>>(readFileSync(csvPath!,'utf8'),{header:true,skipEmptyLines:true}).data;
 const teachers=Array.from(new Map(rows.map(r=>[r.guru_id,{sourceId:r.guru_id,name:r.nama_guru}])).values());
 const result=prepareImport({label:'Petang PDF',effectiveOn:today(),data:{teachers,rows},mapping:{}},[],'pdf-petang');
 expect(result.lessons).toHaveLength(1363);expect(result.teachers).toHaveLength(51);
 for(let i=0;i<rows.length;i++){
  const r=rows[i],l=result.lessons[i];
  expect(l.period).toBe(Number(r.waktu));
  expect(l.start).toBe(Number(r.masa_mula.slice(0,2))*60+Number(r.masa_mula.slice(3)));
  expect(l.end).toBe(Number(r.masa_tamat.slice(0,2))*60+Number(r.masa_tamat.slice(3)));
 }
});
