import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, Pressable, Vibration } from 'react-native';
import * as Location from 'expo-location';
import { useAudioPlayer, setAudioModeAsync } from 'expo-audio';
import MapView, { Marker, Circle } from 'react-native-maps';

const RADIUS_OPTIONS = [1, 2, 5, 10]; // km options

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
  const [destination, setDestination] = useState(null);
  const [radiusKm, setRadiusKm] = useState(2);
  const [distance, setDistance] = useState(null);
  const [alarmActive, setAlarmActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  const player = useAudioPlayer(require('./assets/alarm.mp3'));
  const isRingingRef = useRef(false);
  const isDismissedRef = useRef(false);

  // 1. Live GPS Tracking start karo
  useEffect(() => {
    let subscription;

    async function startTracking() {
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
          timeInterval: 4000,
          distanceInterval: 10,
        },
        (loc) => {
          setLocation(loc.coords);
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

  // 2. Har baar location, destination ya radius badalne par distance check karo
  useEffect(() => {
    if (!location || !destination) {
      setDistance(null);
      return;
    }

    const dist = getDistanceInKm(
      location.latitude,
      location.longitude,
      destination.latitude,
      destination.longitude
    );
    setDistance(dist);

    if (
      dist <= radiusKm &&
      !isRingingRef.current &&
      !isDismissedRef.current
    ) {
      isRingingRef.current = true;
      setAlarmActive(true);
      Vibration.vibrate([500, 1000, 500, 1000], true);
      player.loop = true;
      player.play();
    }
  }, [location, destination, radiusKm, player]);

  // Map par tap karke naya destination set karo
  const handleMapPress = (event) => {
    const coords = event.nativeEvent.coordinate;
    setDestination(coords);
    // Naye destination ke liye alarm reset karo
    isDismissedRef.current = false;
    if (isRingingRef.current) {
      stopAlarm(false);
    }
  };

  const stopAlarm = (markDismissed = true) => {
    isRingingRef.current = false;
    if (markDismissed) isDismissedRef.current = true;
    setAlarmActive(false);
    Vibration.cancel();
    player.pause();
    player.seekTo(0);
  };

  return (
    <View style={[styles.container, alarmActive && styles.alarmBackground]}>
      {/* Top Map Section */}
      <View style={styles.mapContainer}>
        {location ? (
          <MapView
            style={styles.map}
            initialRegion={{
              latitude: location.latitude,
              longitude: location.longitude,
              latitudeDelta: 0.08,
              longitudeDelta: 0.08,
            }}
            showsUserLocation={true}
            onPress={handleMapPress}
          >
            {destination && (
              <>
                <Marker
                  coordinate={destination}
                  title="Destination"
                  pinColor="red"
                />
                <Circle
                  center={destination}
                  radius={radiusKm * 1000} // meters mein
                  strokeColor="rgba(255, 82, 82, 0.9)"
                  fillColor="rgba(255, 82, 82, 0.25)"
                />
              </>
            )}
          </MapView>
        ) : (
          <View style={styles.loadingBox}>
            <Text style={styles.loadingText}>
              {errorMsg || 'GPS aur Map load ho raha hai...'}
            </Text>
          </View>
        )}
      </View>

      {/* Bottom Controls Section */}
      <View style={styles.panel}>
        <Text style={styles.hint}>
          {destination
            ? `Distance: ${distance !== null ? distance.toFixed(2) : '--'} km`
            : 'Map par kahin bhi tap karke station pin karo'}
        </Text>

        {/* Radius Selector Buttons */}
        <View style={styles.radiusRow}>
          {RADIUS_OPTIONS.map((km) => (
            <Pressable
              key={km}
              style={[
                styles.radiusBtn,
                radiusKm === km && styles.radiusBtnActive,
              ]}
              onPress={() => {
                setRadiusKm(km);
                isDismissedRef.current = false;
              }}
            >
              <Text
                style={[
                  styles.radiusText,
                  radiusKm === km && styles.radiusTextActive,
                ]}
              >
                {km} km
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Alarm Stop Button */}
        {alarmActive && (
          <Pressable style={styles.stopButton} onPress={() => stopAlarm(true)}>
            <Text style={styles.stopButtonText}>STATION AA GAYA! STOP ALARM</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#121212',
  },
  alarmBackground: {
    backgroundColor: '#b71c1c',
  },
  mapContainer: {
    flex: 1,
  },
  map: {
    width: '100%',
    height: '100%',
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  loadingText: {
    color: '#ffffff',
    fontSize: 16,
  },
  panel: {
    padding: 20,
    backgroundColor: '#1e1e1e',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  hint: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 15,
  },
  radiusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 15,
  },
  radiusBtn: {
    flex: 1,
    marginHorizontal: 4,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#2c2c2c',
    alignItems: 'center',
  },
  radiusBtnActive: {
    backgroundColor: '#4caf50',
  },
  radiusText: {
    color: '#cccccc',
    fontWeight: '600',
  },
  radiusTextActive: {
    color: '#ffffff',
    fontWeight: 'bold',
  },
  stopButton: {
    backgroundColor: '#ff5252',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  stopButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});