const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// Active trips memory mein store honge (Testing ke liye)
const trips = {};

// 1. Traveler naya trip create karega -> 6-digit code milega
app.post('/create-trip', (req, res) => {
  const { destinationName } = req.body;
  const code = Math.floor(100000 + Math.random() * 900000).toString();

  trips[code] = {
    code,
    destinationName: destinationName || 'Destination',
    alarmTriggered: false,
    guardianJoined: false,
  };

  console.log(`Trip Created: ${code} (${trips[code].destinationName})`);
  res.json({ success: true, code });
});

// 2. Guardian 6-digit code daal kar trip join karega
app.post('/join-trip', (req, res) => {
  const { code } = req.body;
  if (!trips[code]) {
    return res.status(404).json({ success: false, message: 'Invalid Trip Code!' });
  }

  trips[code].guardianJoined = true;
  console.log(`Guardian Joined Trip: ${code}`);
  res.json({ success: true, trip: trips[code] });
});

// 3. Jaise hi Traveler geofence mein aaye, ye API hit hogi
app.post('/trigger-alarm', (req, res) => {
  const { code } = req.body;
  if (!trips[code]) {
    return res.status(404).json({ success: false, message: 'Trip not found' });
  }

  trips[code].alarmTriggered = true;
  console.log(`ALARM TRIGGERED for Trip: ${code}`);
  res.json({ success: true });
});

// 4. Guardian ka phone har 3 second mein check karega ki alarm baja ya nahi
app.get('/trip/:code', (req, res) => {
  const trip = trips[req.params.code];
  if (!trip) {
    return res.status(404).json({ success: false, message: 'Trip not found' });
  }
  res.json({ success: true, trip });
});

const PORT = 5000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Travel Alarm Backend running on port ${PORT}`);
});