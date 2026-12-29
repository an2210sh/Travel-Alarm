import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Pressable,
  Vibration,
  TextInput,
  Keyboard,
  ActivityIndicator,
} from 'react-native';
import * as Location from 'expo-location';
import { useAudioPlayer, setAudioModeAsync } from 'expo-audio';
import MapView, { Marker, Circle } from 'react-native-maps';

const MODES = [
  { id: 'train', label: 'Train', defaultRadius: 10, hint: 'Railway Station' },
  { id: 'bus', label: 'Bus', defaultRadius: 3, hint: 'Bus Stand / Stop' },
  { id: 'metro', label: 'Metro', defaultRadius: 1, hint: 'Metro Station' },
];

const RADIUS_OPTIONS = [1, 3, 5, 10]; // km options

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
  const [mode, setMode] = useState('train');
  const [radiusKm, setRadiusKm] = useState(10);
  const [distance, setDistance] = useState(null);
  const [alarmActive, setAlarmActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  // Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  const mapRef = useRef(null);
  const player = useAudioPlayer(require('./assets/alarm.mp3'));
  const isRingingRef = useRef(false);
  const isDismissedRef = useRef(false);

  // 1. Live GPS Tracking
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

  // 2. Distance & Alarm Check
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

  // Mode change hone par smart default radius set karo
  const handleModeChange = (selectedMode) => {
    setMode(selectedMode.id);
    setRadiusKm(selectedMode.defaultRadius);
    isDismissedRef.current = false;
  };

  // Free OpenStreetMap Nominatim Search (India focused)
 const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    Keyboard.dismiss();
    setIsSearching(true);
    setSearchResults([]);
    setErrorMsg(null);

    try {
      const q = searchQuery.trim();
      let url = '';

      if (mode === 'train') {
        const query = encodeURIComponent(`${q} railway station`);
        url = `https://nominatim.openstreetmap.org/search?format=json&q=${query}&countrycodes=in&limit=15`;
      } else if (mode === 'metro') {
        const query = encodeURIComponent(`${q} metro station`);
        url = `https://nominatim.openstreetmap.org/search?format=json&q=${query}&countrycodes=in&limit=15`;
      } else {
        // Bus / Local areas: Current location ke aas-paas bias karo
        const query = encodeURIComponent(q);
        let bias = '';
        if (location) {
          const left = location.longitude - 0.5;
          const right = location.longitude + 0.5;
          const top = location.latitude + 0.5;
          const bottom = location.latitude - 0.5;
          bias = `&viewbox=${left},${top},${right},${bottom}`;
        }
        url = `https://nominatim.openstreetmap.org/search?format=json&q=${query}&countrycodes=in&limit=10${bias}`;
      }

      const response = await fetch(url, {
        headers: { 'User-Agent': 'TravelAlarmApp/1.0' },
      });
      let data = await response.json();

      // Strict filtering taaki Train/Metro mein sirf stations aayein
      if (mode === 'train') {
        const onlyStations = data.filter(
          (item) =>
            item.class === 'railway' ||
            item.type === 'station' ||
            item.display_name.toLowerCase().includes('railway') ||
            item.display_name.toLowerCase().includes('junction')
        );
        data = onlyStations.slice(0, 5);
      } else if (mode === 'metro') {
        const onlyMetro = data.filter(
          (item) =>
            item.class === 'railway' ||
            item.display_name.toLowerCase().includes('metro')
        );
        data = onlyMetro.slice(0, 5);
      } else {
        data = data.slice(0, 6);
      }

      if (data.length === 0) {
        setErrorMsg(`Koi ${mode} location nahi mili. Dusra naam try karo.`);
      }
      setSearchResults(data);
    } catch (err) {
      setErrorMsg('Search fail ho gaya. Internet check karo.');
    } finally {
      setIsSearching(false);
    }
  };

  // Search result select karne par map zoom + pin set karo
  const handleSelectPlace = (place) => {
    const coords = {
      latitude: parseFloat(place.lat),
      longitude: parseFloat(place.lon),
      name: place.display_name.split(',')[0],
    };

    setDestination(coords);
    setSearchResults([]);
    setSearchQuery(coords.name);
    isDismissedRef.current = false;
    if (isRingingRef.current) stopAlarm(false);

    if (mapRef.current) {
      mapRef.current.animateToRegion(
        {
          latitude: coords.latitude,
          longitude: coords.longitude,
          latitudeDelta: 0.1,
          longitudeDelta: 0.1,
        },
        800
      );
    }
  };

  const handleMapPress = (event) => {
    const coords = event.nativeEvent.coordinate;
    setDestination({ ...coords, name: 'Pinned Location' });
    setSearchResults([]);
    isDismissedRef.current = false;
    if (isRingingRef.current) stopAlarm(false);
  };

  const stopAlarm = (markDismissed = true) => {
    isRingingRef.current = false;
    if (markDismissed) isDismissedRef.current = true;
    setAlarmActive(false);
    Vibration.cancel();
    player.pause();
    player.seekTo(0);
  };

  const currentModeObj = MODES.find((m) => m.id === mode);

  return (
    <View style={[styles.container, alarmActive && styles.alarmBackground]}>
      {/* Top Overlay: Mode Selector + Search Bar */}
      <View style={styles.topOverlay}>
        <View style={styles.modeRow}>
          {MODES.map((m) => (
            <Pressable
              key={m.id}
              style={[styles.modeBtn, mode === m.id && styles.modeBtnActive]}
              onPress={() => handleModeChange(m)}
            >
              <Text
                style={[
                  styles.modeText,
                  mode === m.id && styles.modeTextActive,
                ]}
              >
                {m.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.searchRow}>
          <TextInput
            style={styles.searchInput}
            placeholder={`Search ${currentModeObj.hint}...`}
            placeholderTextColor="#888"
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={handleSearch}
            returnKeyType="search"
          />
          <Pressable style={styles.searchBtn} onPress={handleSearch}>
            {isSearching ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.searchBtnText}>Go</Text>
            )}
          </Pressable>
        </View>

        {/* Search Results Dropdown */}
        {searchResults.length > 0 && (
          <View style={styles.resultsBox}>
            {searchResults.map((item) => (
              <Pressable
                key={item.place_id}
                style={styles.resultItem}
                onPress={() => handleSelectPlace(item)}
              >
                <Text style={styles.resultText} numberOfLines={2}>
                  {item.display_name}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {/* Map Section */}
      <View style={styles.mapContainer}>
        {location ? (
          <MapView
            ref={mapRef}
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
                  title={destination.name}
                  pinColor="red"
                />
                <Circle
                  center={destination}
                  radius={radiusKm * 1000}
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
            ? `${destination.name} • ${distance !== null ? distance.toFixed(2) : '--'} km`
            : 'Station search karo ya map par tap karo'}
        </Text>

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
  topOverlay: {
    position: 'absolute',
    top: 45,
    left: 15,
    right: 15,
    zIndex: 10,
  },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(30, 30, 30, 0.92)',
    borderRadius: 12,
    padding: 4,
    marginBottom: 8,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  modeBtnActive: {
    backgroundColor: '#4caf50',
  },
  modeText: {
    color: '#bbb',
    fontWeight: '600',
  },
  modeTextActive: {
    color: '#fff',
    fontWeight: 'bold',
  },
  searchRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(30, 30, 30, 0.95)',
    borderRadius: 12,
    overflow: 'hidden',
  },
  searchInput: {
    flex: 1,
    color: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  searchBtn: {
    backgroundColor: '#4caf50',
    paddingHorizontal: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 15,
  },
  resultsBox: {
    backgroundColor: '#1e1e1e',
    borderRadius: 12,
    marginTop: 6,
    maxHeight: 200,
    borderWidth: 1,
    borderColor: '#333',
  },
  resultItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#2c2c2c',
  },
  resultText: {
    color: '#eee',
    fontSize: 14,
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
    fontSize: 16,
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