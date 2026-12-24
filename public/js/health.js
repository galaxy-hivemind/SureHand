import { $, showError } from './common.js';

const yesNo = (value) => (value ? 'set' : 'missing');

try {
  // Read the body even on 503, so a broken database still shows what is set up.
  const health = await (await fetch('/api/health')).json();
  const facts = {
    'Database': `${health.database}, ${health.ok ? 'reachable' : 'NOT reachable'}`,
    'Gemini key': yesNo(health.geminiKey),
    ...health.geminiModels,
    'Clean-up secret': yesNo(health.cronSecret),
    'Sample data': health.sampleData
      ? `${health.sampleData.workers} workers, ${health.sampleData.jobs} jobs, ${health.sampleData.trades} trades`
      : 'unknown',
    'Server region': health.region,
    'Version': health.commit ?? 'local',
  };
  for (const [name, value] of Object.entries(facts)) {
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = name;
    detail.textContent = value;
    $('#facts').append(term, detail);
  }
} catch {
  showError(new Error('The server did not answer.'));
}
