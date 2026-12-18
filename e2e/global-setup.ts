import { generateFixture } from '../scripts/generate-fixture.mjs';
import { generateLabeledFixture } from './support/labeled-fixture';
import { FIXTURE_PDF, LABELED_FIXTURE_PDF } from './support/paths';

export default async function globalSetup(): Promise<void> {
  await generateFixture(FIXTURE_PDF);
  await generateLabeledFixture(FIXTURE_PDF, LABELED_FIXTURE_PDF);
}
