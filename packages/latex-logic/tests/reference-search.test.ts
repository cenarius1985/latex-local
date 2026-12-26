/// <reference types="node" />
import { expect, it } from 'vitest';
import { refContext, prepareRows, searchRows, newLabel, liveRows, citations } from '../src/reference-search';

const ctx = (s:string) => refContext(s,s.length)!;
it('understands notes, stars, literal contexts and lists',()=>{
  for (const cmd of citations) expect(ctx('\\'+cmd+'*[see]\n[p. 5]{A, b').mode).toBe('cite');
  for (const cmd of ['ref','eqref','pageref','autoref','cref','Cref','nameref','vref','cpageref','subref'])
    expect(ctx('\\'+cmd+'{').mode).toBe('ref');
  for (const s of ['% \\cite{','\\verb|\\ref{','\\begin{minted}{tex}\\cite{','\\\\ref{','\\nocite{*','\\unknown{'])
    expect(ctx(s)).toBeNull();
  for (const cmd of ['input','include','includegraphics[width=\\linewidth]'])
    expect(ctx('\\'+cmd+'{').mode).toBe('path');
  const s = '\\citep[see][p. 2]{A, garcia 2024 , Z}';
  const c = refContext(s,s.indexOf('2024'))!;
  expect([s.slice(c.from,c.to),...c.used]).toEqual(['garcia 2024','A','Z']);
  expect(ctx('\\cite{abc').close).toBe(true);
  expect(refContext('\\ref{a prose',6)?.to).toBe(6);
});

it('ranks exact, prefix, partial and metadata, preserving punctuation and duplicates',()=>{
  const rows = liveRows('a.bib','@article{A:B,author={García},year=2024,doi={10.555/test}}\n@misc{X,title={A:B}}\n@misc{A:B-C,title={Z}}\n@misc{ZA:B,title={Z}}');
  const index = prepareRows([...rows,rows[0]]);
  const keys=(q:string)=>searchRows(index,ctx('\\cite{'+q)).map(i=>i.row.key);
  expect(keys('a:b')).toEqual(['A:B','A:B-C','ZA:B','X']);
  expect(keys('2024 garcia 10.555')).toEqual(['A:B']);
  expect(keys('A:B, garcia')).toEqual([]);
  expect(searchRows(index,ctx('\\cite{a:b'))[0].group.length).toBe(2);
});

it('suggests labels by type and caption and avoids collisions',()=>{
  const text='\\begin{figure}\\caption{Árbol}\\label{fig:arbol}\\end{figure}\\begin{align}\\label{z}\\end{align}';
  const rows=liveRows('sec.tex',text);
  expect(searchRows(prepareRows(rows),ctx('\\eqref{'))[0].row.key).toBe('z');
  const s='\\begin{figure}\\caption{Árbol}\\label{';
  expect(newLabel(s,ctx(s),rows)).toBe('fig:arbol-2');
});

it('benchmarks a large synthetic article',()=>{
  const start=performance.now(), heap=process.memoryUsage().heapUsed;
  const index=prepareRows(Array.from({length:12000},(_,i)=>({kind:i<10000?'cite':'figure',
    key:'key-'+i,author:'García, Ana',year:'2024',title:'An example',path:'file',line:i+1})));
  const init=performance.now()-start, mb=(process.memoryUsage().heapUsed-heap)/1048576;
  const times=Array.from({length:100},(_,i)=>{
    const t=performance.now();
    searchRows(index,ctx(i%2?'\\cite{garcia 2024 '+i:'\\ref{key-'+i));
    return performance.now()-t;
  }).sort((a,b)=>a-b);
  console.log({init,mb,p95:times[94]});
  expect(times[94]).toBeLessThan(100);
});
