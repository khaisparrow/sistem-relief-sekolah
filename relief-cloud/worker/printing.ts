import {assert,dateValue,dayView,text} from '../shared/domain';
import type {PrintReport,PrintRequest} from '../shared/model';
import {context,type Database} from './db';
export class PrintingService{
 constructor(private db:Database,private schoolName?:string,private sessionId='pagi'){}
 report(date:string,raw:PrintRequest):Promise<PrintReport>{
  dateValue(date);assert(['all','batch','selected'].includes(raw.mode),'Mod cetakan tidak sah.');
  if(raw.mode==='batch')assert(typeof raw.batchId==='string'&&/^[a-f\d-]{36}$/.test(raw.batchId),'Pilih simpanan relief yang sah.');
  if(raw.mode==='selected')assert(Array.isArray(raw.ids)&&raw.ids.length>0&&raw.ids.length<=1000&&new Set(raw.ids).size===raw.ids.length&&raw.ids.every(id=>typeof id==='string'&&id.length<=100),'Pilih rekod relief yang hendak dicetak.');
  const teacherId=raw.teacherId?text(raw.teacherId,100):'';
  return this.db.read(async tx=>{
   const c=await context(tx,date,this.sessionId);if(this.schoolName)c.schoolName=this.schoolName;const view=dayView(c);
   let tasks=view.tasks;
   if(raw.mode==='batch')tasks=tasks.filter(t=>t.assignment?.batchId===raw.batchId);
   if(raw.mode==='selected'){tasks=tasks.filter(t=>t.assignment&&raw.ids!.includes(t.assignment.id));assert(tasks.length===raw.ids!.length,'Pilihan cetakan berubah atau telah dibatalkan. Muat semula dan pilih rekod aktif.',409);}
   if(teacherId)tasks=tasks.filter(t=>t.assignment?.teacherId===teacherId);
   assert(raw.mode==='all'&&!teacherId||tasks.length>0,'Tiada relief aktif dalam pilihan cetakan ini.',409);
   return {scopeLabel:raw.mode==='batch'?'Relief baharu — simpanan dipilih':raw.mode==='selected'?'Relief terpilih':'Jadual relief penuh',day:{...view,tasks,orphaned:[],stats:{absent:new Set(tasks.map(t=>t.teacherId)).size,total:tasks.length,assigned:tasks.filter(t=>t.status==='DITETAPKAN').length,pending:tasks.filter(t=>!t.assignment).length,warnings:tasks.filter(t=>t.warnings.length>0).length,activeAssignments:tasks.filter(t=>!!t.assignment).length}}};
  });
 }
}
