#!/usr/bin/env node
// Offline-only CLI. Read an authorized private JSONL export; output private
// candidate plan to stdout, aggregate counts to stderr. No connection or writes.
import {createReadStream,statSync} from "node:fs";
import {createInterface} from "node:readline";
import {screenWave2Row,summarizeScreens,VALIDATOR_VERSION} from "../supabase/functions/_shared/rss-wave2-validator.ts";
if(process.argv.length!==3&&process.argv.length!==4)throw Error("usage: node scripts/screen-rss-wave2-proposals.mjs PRIVATE.jsonl [ISO_SCREENED_AT]");
const path=process.argv[2],now=process.argv[3]?Date.parse(process.argv[3]):Date.now();
if(!Number.isFinite(now))throw Error("invalid_screening_time");
const info=statSync(path);if(!info.isFile()||info.size>256*1024*1024)throw Error("input_file_exceeds_bound");
const input=createInterface({input:createReadStream(path,{encoding:"utf8"}),crlfDelay:Infinity});
const output=[],seen=new Set();let lineNo=0;
for await(const line of input){
 lineNo++;if(!line.trim())continue;
 if(output.length>=60000||Buffer.byteLength(line)>128*1024)throw Error("input_row_bound:"+lineNo);
 let row;try{row=JSON.parse(line)}catch{throw Error("invalid_json_line:"+lineNo)}
 if(!row||!["episode","show"].includes(row.lane)||typeof row.target_id!=="string"||!row.target_id)throw Error("invalid_identity:"+lineNo);
 const key=row.lane+"|"+row.target_id;if(seen.has(key))throw Error("duplicate_target:"+lineNo);seen.add(key);
 output.push(screenWave2Row(row,now));
}
// No partial output on malformed/duplicate rows; plans are private artifacts.
for(const row of output)process.stdout.write(JSON.stringify({...row,screened_at:new Date(now).toISOString()})+"\n");
process.stderr.write(JSON.stringify({validator:VALIDATOR_VERSION,screened_at:new Date(now).toISOString(),...summarizeScreens(output)})+"\n");
