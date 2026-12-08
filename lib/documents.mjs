import cloudbase from '@cloudbase/node-sdk';
import pg from 'pg';
import {randomUUID,createHash} from 'node:crypto';
export const names=['categories','products','skus','guests','carts','addresses','orders','admin_accounts','admin_sessions','login_limits'];
export const prefix=()=>{const p=process.env.MALL_PREFIX||'xianji_v1_';if(!/^xianji_[a-z0-9_]{1,22}_$/.test(p))throw Error('Invalid MALL_PREFIX');return p};
export const digest=s=>createHash('sha256').update(s).digest('hex');
export const id=randomUUID;
let db,pool;
export function cloud(){if(!process.env.CLOUDBASE_ENV_ID)throw Error('CLOUDBASE_ENV_ID required');return db??=cloudbase.init({env:process.env.CLOUDBASE_ENV_ID,...(process.env.CLOUDBASE_API_KEY?{accessKey:process.env.CLOUDBASE_API_KEY}:{})}).database()}
function check(k){if(!names.includes(k))throw Error('unknown collection');return prefix()+k}
function cloudAccess(client){return {
 async get(k,i){const r=await client.collection(check(k)).doc(i).get();return (Array.isArray(r.data)?r.data[0]:r.data)||null},
 async put(k,i,value){const {_id,...data}=value;await client.collection(check(k)).doc(i).set(data)},
 async del(k,i){await client.collection(check(k)).doc(i).remove()},
 async list(k,filter={}){let all=[];for(let n=0;;n+=100){const {data}=await client.collection(check(k)).where(filter).orderBy('_id','asc').skip(n).limit(100).get();all.push(...data);if(data.length<100)return all}}
}}
// Local integration mode is explicit and stores documents in a separate PostgreSQL table.
function local(){return process.env.MALL_DRIVER==='local-docs' && process.env.NODE_ENV!=='production'}
function pgpool(){if(!process.env.DATABASE_URL)throw Error('DATABASE_URL required');return pool??=new pg.Pool({connectionString:process.env.DATABASE_URL})}
export async function prepareLocal(){if(!local())throw Error('not local');await pgpool().query('CREATE TABLE IF NOT EXISTS xianji_local_documents (collection text NOT NULL, id text NOT NULL, data jsonb NOT NULL, PRIMARY KEY(collection,id))')}
function pgAccess(c){return {
 async get(k,i){return (await c.query('SELECT data FROM xianji_local_documents WHERE collection=$1 AND id=$2',[check(k),i])).rows[0]?.data??null},
 async put(k,i,v){await c.query('INSERT INTO xianji_local_documents VALUES ($1,$2,$3) ON CONFLICT(collection,id) DO UPDATE SET data=excluded.data',[check(k),i,{...v,_id:i}])},
 async del(k,i){await c.query('DELETE FROM xianji_local_documents WHERE collection=$1 AND id=$2',[check(k),i])},
 async list(k,f={}){return (await c.query('SELECT data FROM xianji_local_documents WHERE collection=$1 AND data @> $2::jsonb ORDER BY id',[check(k),JSON.stringify(f)])).rows.map(r=>r.data)}
}}
export const read=()=>local()?pgAccess(pgpool()):cloudAccess(cloud());
export async function atomic(fn){if(!local())return cloud().runTransaction(tx=>fn(cloudAccess(tx)));const c=await pgpool().connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[prefix()]);const r=await fn(pgAccess(c));await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
export async function close(){await pool?.end()}
