import 'dotenv/config';
import app from './app.js';

const PORT = process.env.PORT || 5002;

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\nEmployee Directory API running at http://localhost:${PORT}`);
});
