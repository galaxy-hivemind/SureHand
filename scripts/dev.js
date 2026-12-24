// Local server. It listens on this computer only.
import app from '../src/app.js';

const port = Number(process.env.PORT) || 3000;

app.listen(port, '127.0.0.1', (err) => {
  if (err) throw err;
  console.log(`SureHand is on http://localhost:${port}`);
});
