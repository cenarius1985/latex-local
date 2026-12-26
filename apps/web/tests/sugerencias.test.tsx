// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {EditorView} from '@codemirror/view';
import {history,undo} from '@codemirror/commands';
import {acceptCompletion,currentCompletions,startCompletion} from '@codemirror/autocomplete';
import {overlay,useSugerencias} from '../src/features/editor/sugerencias';
import {api} from '../src/lib/client/api';

vi.mock('../src/lib/client/api',()=>({api:vi.fn()}));
const index={issues:[],main:'main.tex',bibs:['r.bib'],revisions:{'main.tex':'1','r.bib':'2'},
  rows:[{path:'r.bib',key:'G:24',kind:'cite',line:1,author:'García',year:'2024'}]};
it('uses unsaved sources instead of stale disk rows',()=>{
  const docs={'r.bib':{revision:'2',sucio:true,contenido:'@misc{New,title={Title}}'}};
  expect(overlay(index,docs,'main.tex','\\label{new}').map(x=>x.key)).toEqual(['new','New']);
});
it('opens CodeMirror, replaces the middle key and undoes once',async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  Range.prototype.getClientRects=()=>[] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect=()=>new DOMRect();
  vi.mocked(api).mockResolvedValue(index);
  const root=createRoot(document.createElement('div'));
  const files:never[]=[], docs={current:{}};
  let extensions!: ReturnType<typeof useSugerencias>['extensions'];
  function Test(){
    extensions=useSugerencias('Demo','main.tex','main.tex',files,docs,false).extensions;
    return null;
  }
  act(()=>root.render(<Test/>));
  const doc='\\citep[see][p. 4]{A, garcia 2024, B}';
  const view=new EditorView({doc,selection:{anchor:doc.indexOf(', B')},extensions:[history(),extensions],parent:document.body});
  try {
    view.focus();
    await act(async()=>{
      startCompletion(view);
      await vi.waitFor(()=>expect(currentCompletions(view.state)[0]?.label).toBe('G:24'));
      await new Promise(r=>setTimeout(r,70));
    });
    act(()=>{expect(acceptCompletion(view)).toBe(true);});
    expect(view.state.doc.toString()).toBe('\\citep[see][p. 4]{A, G:24, B}');
    act(()=>{undo(view);});
    expect(view.state.doc.toString()).toBe(doc);
    expect(api).toHaveBeenCalledTimes(1);
    await act(async()=>{
      view.dispatch({changes:{from:0,to:doc.length,insert:'\\cite'},selection:{anchor:5},userEvent:'input.type'});
      await vi.waitFor(()=>expect(currentCompletions(view.state)[0]?.label).toBe('\\cite{}'));
      await new Promise(r=>setTimeout(r,70));
      expect(acceptCompletion(view)).toBe(true);
      expect(view.state.doc.toString()).toBe('\\cite{}');
      expect(view.state.selection.main.head).toBe(6);
      await vi.waitFor(()=>expect(currentCompletions(view.state)[0]?.label).toBe('G:24'));
      view.dispatch({changes:{from:6,insert:'g'},selection:{anchor:7},userEvent:'input.type'});
      await vi.waitFor(()=>expect(currentCompletions(view.state)[0]?.label).toBe('G:24'));
    });
    expect(api).toHaveBeenCalledTimes(1);
  } finally {
    view.destroy();
    act(()=>root.unmount());
    vi.unstubAllGlobals();
  }
});
