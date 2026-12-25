/** Checks the test piece for every marble size: npx tsx scripts/testpiece.ts */
import { checkPrint } from '../src/core/printcheck.ts';
import { testPiece } from '../src/core/testpiece.ts';

async function main() {
  for (const marble of [12, 14, 16, 18, 20]) {
    const { solid, parts } = await testPiece(marble);
    const { worstOverhang, floating } = checkPrint(solid.mesh);
    console.log(
      `${marble} mm: ${solid.size.map((x) => x.toFixed(0)).join(' × ')} mm, ${(solid.volume / 1000).toFixed(1)} cm³,`,
      `${solid.bodies} body, overhang ${worstOverhang.toFixed(1)} mm², floating ${floating.map((f) => f.height.toFixed(2)).join(' ') || 'none'},`,
      `flipper at ${parts.flipper?.at}`,
    );
  }
}
await main();
