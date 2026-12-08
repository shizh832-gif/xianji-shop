import type {Sku,Category} from './types';
import * as legacy from './store';
import * as docs from './mall.mjs';
const backend=()=>process.env.MALL_DRIVER==='legacy'||(process.env.NODE_ENV==='development'&&!!process.env.DATABASE_URL&&!process.env.MALL_DRIVER&&!process.env.CLOUDBASE_ENV_ID)?legacy:docs;
export const home=():Promise<{categories:Category[],recommended:Sku[]}>=>backend().home();
export const variants=(id:string):Promise<Sku[]>=>backend().variants(id);
export const catalogPage=(cat:string|null,n:number,cursor:string|null):Promise<{items:Sku[],nextCursor:string|null}>=>backend().catalogPage(cat,n,cursor);
