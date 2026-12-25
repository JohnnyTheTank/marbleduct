/** Checks the test piece for every marble size: npx tsx scripts/testpiece.ts */
import { estimate } from '../src/core/estimate.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { testPiece } from '../src/core/testpiece.ts';
import { fitErrors } from '../test/fit.ts';

async function main() {
  const k = await loadKernel();
  for (const marble of [12, 14, 16, 18, 20]) {
    const { solid, bodies } = await testPiece(marble);
    const { grams, hours } = estimate(bodies.map((b) => b.mesh));
    console.log(
      `${marble} mm: ${solid.size.map((x) => x.toFixed(0)).join(' × ')} mm,`,
      `about ${grams.toFixed(0)} g and ${hours.toFixed(1)} h,`,
      fitErrors(k, bodies).join('; ') || 'everything fits',
    );
  }
}
await main();
