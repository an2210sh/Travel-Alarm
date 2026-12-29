import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, Pressable, Vibration } from 'react-native';
import * as Location from 'expo-location';
import { useAudioPlayer, setAudioModeAsync } from 'expo-audio';

// 1. Apna test destination yahan rakho
const DESTINATION = {
  name: 'New Delhi Railway Station',
  latitude: 26.2460,
  longitude: 82.0551,
};

const TRIGGER_RADIUS_KM = 2.0;

function getDistanceInKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default function App() {
  const [location, setLocation] = useState(null);
  const [distance, setDistance] = useState(null);
  const [alarmActive, setAlarmActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  // Audio player load karo
  const player = useAudioPlayer(require('./assets/alarm.mp3'));

  // Refs taaki stop dabane ke baad alarm bar-bar restart na ho
  const isRingingRef = useRef(false);
  const isDismissedRef = useRef(false);

  useEffect(() => {
    let subscription;

    async function startTracking() {
      // Silent mode mein bhi alarm baje
   await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
      });

      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setErrorMsg('Location permission denied! Settings se allow karo.');
        return;
      }

      subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 5000,
          distanceInterval: 10,
        },
        (loc) => {
          setLocation(loc.coords);

          const dist = getDistanceInKm(
            loc.coords.latitude,
            loc.coords.longitude,
            DESTINATION.latitude,
            DESTINATION.longitude
          );
          setDistance(dist);

          // Radius ke andar aate hi alarm + sound bajao
          if (
            dist <= TRIGGER_RADIUS_KM &&
            !isRingingRef.current &&
            !isDismissedRef.current
          ) {
            isRingingRef.current = true;
            setAlarmActive(true);
            Vibration.vibrate([500, 1000, 500, 1000], true);
            player.loop = true;
            player.play();
          }
        }
      );
    }

    startTracking();

    return () => {
      if (subscription) subscription.remove();
      Vibration.cancel();
      player.pause();
    };
  }, [player]);

  const stopAlarm = () => {
    isRingingRef.current = false;
    isDismissedRef.current = true;
    setAlarmActive(false);
    Vibration.cancel();
    player.pause();
    player.seekTo(0);
  };

  return (
    <View style={[styles.container, alarmActive && styles.alarmBackground]}>
      <Text style={styles.title}>Travel Alarm (v1)</Text>
      <Text style={styles.subtitle}>Target: {DESTINATION.name}</Text>

      {errorMsg ? (
        <Text style={styles.error}>{errorMsg}</Text>
      ) : (
        <View style={styles.card}>
          <Text style={styles.label}>Tumhari Live Location:</Text>
          <Text style={styles.value}>
            {location
              ? `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`
              : 'GPS dhoondh raha hai...'}
          </Text>

          <Text style={styles.label}>Destination se Doori:</Text>
          <Text style={styles.distanceText}>
            {distance !== null ? `${distance.toFixed(2)} km` : '-- km'}
          </Text>
        </View>
      )}

      {alarmActive && (
        <View style={styles.alarmBox}>
          <Text style={styles.alarmText}>STATION AA GAYA! UTH JAO!</Text>
          <Pressable style={styles.stopButton} onPress={stopAlarm}>
            <Text style={styles.stopButtonText}>STOP ALARM</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#121212',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  alarmBackground: {
    backgroundColor: '#b71c1c',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 5,
  },
  subtitle: {
    fontSize: 16,
    color: '#bbbbbb',
    marginBottom: 30,
  },
  card: {
    backgroundColor: '#1e1e1e',
    padding: 25,
    borderRadius: 15,
    width: '100%',
    alignItems: 'center',
  },
  label: {
    fontSize: 14,
    color: '#aaaaaa',
    marginTop: 10,
  },
  value: {
    fontSize: 16,
    color: '#ffffff',
    fontWeight: '600',
    marginTop: 4,
  },
  distanceText: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#4caf50',
    marginTop: 5,
  },
  error: {
    color: '#ff5252',
    fontSize: 16,
    textAlign: 'center',
  },
  alarmBox: {
    marginTop: 30,
    alignItems: 'center',
    width: '100%',
  },
  alarmText: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 15,
  },
  stopButton: {
    backgroundColor: '#ffffff',
    paddingVertical: 15,
    paddingHorizontal: 40,
    borderRadius: 30,
  },
  stopButtonText: {
    color: '#b71c1c',
    fontSize: 18,
    fontWeight: 'bold',
  },
});