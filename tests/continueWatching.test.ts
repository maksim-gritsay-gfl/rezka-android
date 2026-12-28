import { describe, it, expect } from 'vitest';
import { mergeContinueWatching } from '../src/core/continueWatching';

describe('mergeContinueWatching', () => {
  const item = { id:'1', title:'Movie', kind:'movie' as const, genre:'', synopsis:'' };
  const other = {...item, id:'2'};
  const record = {item, position:80, duration:100, updatedAt:1000, completed:false};

  it('sorts by newest activity and preserves local progress even after a newer website visit', () => {
    const result = mergeContinueWatching([record], [
      {item:other, updatedAt:1500, info:'Episode 3'},
      {item:{...item,title:'Translated title'}, updatedAt:2000},
      {item:other, updatedAt:1100}
    ]);
    expect(result.map(row=>row.item.id)).toEqual(['1','2']);
    expect(result[0].record).toBe(record);
    expect(result[1].record).toBeUndefined();
    expect(result[1].info).toBe('Episode 3');
    expect(record.updatedAt).toBe(1000);
  });

  it.each([{position:100, completed:true},{position:0, completed:false}])(
    'hides older saves after local completion or restart at $position', state=>{
      const local=[record,{...record,...state,episode:'2',updatedAt:2000}];
      expect(mergeContinueWatching(local,[{item,updatedAt:1500}])).toEqual([]);
      expect(mergeContinueWatching(local,[{item,updatedAt:3000}])).toEqual([{item,updatedAt:3000}]);
    });

  it('keeps different titles with the same name and preserves website order on date ties',()=>{
    const rows=[{item:other,updatedAt:1000},{item,updatedAt:1000}];
    expect(mergeContinueWatching([],rows)).toEqual(rows);
    expect(mergeContinueWatching([record],[])[0].record).toBe(record);
  });
});
