import {expect,test} from 'vitest';
import {submittedParts} from './calculations';
test('la hora de envío se muestra en Bolivia, incluso cuando cambia el día',()=>{
 expect(submittedParts('2026-12-15T02:30:00.000Z')).toEqual({day:'14/12/2026',time:'22:30'});
});
