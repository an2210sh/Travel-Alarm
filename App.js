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
  Alert,
} from 'react-native';
import * as Location from 'expo-location';
import { useAudioPlayer, setAudioModeAsync } from 'expo-audio';
import MapView, { Marker, Circle } from 'react-native-maps';

// Tumhara Laptop IP + Port 5000
const BACKEND_URL = 'http://10.48.146.80:5000';

const MODES = [
  { id: 'train', label: 'Train', defaultRadius: 10, hint: 'Railway Station' },
  { id: 'bus', label: 'Bus', defaultRadius: 3, hint: 'Bus Stand / Stop' },
  { id: 'metro', label: 'Metro', defaultRadius: 1, hint: 'Metro Station' },
];

const RADIUS_OPTIONS = [1, 3, 5, 10];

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
  // Role: 'traveler' ya 'guardian'
  const [role, setRole] = useState('traveler');

  // Traveler states
  const [location, setLocation] = useState(null);
  const [destination, setDestination] = useState(null);
  const [mode, setMode] = useState('train');
  const [radiusKm, setRadiusKm] = useState(10);
  const [distance, setDistance] = useState(null);
  const [tripCode, setTripCode] = useState(null);

  // Guardian states
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinedTrip, setJoinedTrip] = useState(null);

  // Common states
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
  const guardianNotifiedRef = useRef(false);

  const startAlarm = () => {
    if (isRingingRef.current || isDismissedRef.current) return;
    isRingingRef.current = true;
    setAlarmActive(true);
    Vibration.vibrate([500, 1000, 500, 1000], true);
    player.loop = true;
    player.play();
  };

  const stopAlarm = (markDismissed = true) => {
    isRingingRef.current = false;
    if (markDismissed) isDismissedRef.current = true;
    setAlarmActive(false);
    Vibration.cancel();
    player.pause();
    player.seekTo(0);
  };

  // 1. Audio + Live GPS Setup
  useEffect(() => {
    let subscription;

    async function init() {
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

    init();

    return () => {
      if (subscription) subscription.remove();
      Vibration.cancel();
      player.pause();
    };
  }, [player]);

  // 2. Traveler Distance & Alarm Logic + Guardian Trigger
  useEffect(() => {
    if (role !== 'traveler' || !location || !destination) {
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

    if (dist <= radiusKm) {
      startAlarm();

      // Agar Trip Code bana hua hai, toh Guardian ko bhi alert bhejo
      if (tripCode && !guardianNotifiedRef.current) {
        guardianNotifiedRef.current = true;
        fetch(`${BACKEND_URL}/trigger-alarm`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: tripCode }),
        }).catch(() => console.log('Guardian trigger failed'));
      }
    }
  }, [role, location, destination, radiusKm, tripCode]);

  // 3. Guardian Polling: Har 3 second mein check karo ki Traveler pahuncha ya nahi
  useEffect(() => {
    if (role !== 'guardian' || !joinedTrip) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/trip/${joinedTrip.code}`);
        const data = await res.json();
        if (data.success && data.trip.alarmTriggered) {
          startAlarm();
        }
      } catch (err) {
        console.log('Polling error:', err);
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [role, joinedTrip]);

  // Traveler: 6-digit Trip Code generate karo
  const handleCreateTrip = async () => {
    if (!destination) {
      Alert.alert('Pehle Destination Set Karo', 'Map par pin drop karo ya station search karo.');
      return;
    }
    try {
      const res = await fetch(`${BACKEND_URL}/create-trip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destinationName: destination.name }),
      });
      const data = await res.json();
      if (data.success) {
        setTripCode(data.code);
        guardianNotifiedRef.current = false;
      }
    } catch (err) {
      Alert.alert('Backend Error', 'Check karo ki laptop pe server.js chal raha hai aur dono same Wi-Fi pe hain.');
    }
  };

  // Guardian: 6-digit Code se Trip join karo
  const handleJoinTrip = async () => {
    if (joinCodeInput.trim().length !== 6) {
      Alert.alert('Invalid Code', '6-digit Trip Code daalo.');
      return;
    }
    Keyboard.dismiss();
    try {
      const res = await fetch(`${BACKEND_URL}/join-trip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: joinCodeInput.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        setJoinedTrip(data.trip);
        isDismissedRef.current = false;
      } else {
        Alert.alert('Not Found', data.message);
      }
    } catch (err) {
      Alert.alert('Connection Error', 'Server se connect nahi ho paya.');
    }
  };

  const handleModeChange = (selectedMode) => {
    setMode(selectedMode.id);
    setRadiusKm(selectedMode.defaultRadius);
    isDismissedRef.current = false;
  };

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
        const query = encodeURIComponent(q);
        let bias = '';
        if (location) {
          bias = `&viewbox=${location.longitude - 0.5},${location.latitude + 0.5},${location.longitude + 0.5},${location.latitude - 0.5}`;
        }
        url = `https://nominatim.openstreetmap.org/search?format=json&q=${query}&countrycodes=in&limit=10${bias}`;
      }

      const response = await fetch(url, {
        headers: { 'User-Agent': 'TravelAlarmApp/1.0' },
      });
      let data = await response.json();

      if (mode === 'train') {
        data = data
          .filter(
            (item) =>
              item.class === 'railway' ||
              item.type === 'station' ||
              item.display_name.toLowerCase().includes('railway') ||
              item.display_name.toLowerCase().includes('junction')
          )
          .slice(0, 5);
      } else if (mode === 'metro') {
        data = data
          .filter(
            (item) =>
              item.class === 'railway' ||
              item.display_name.toLowerCase().includes('metro')
          )
          .slice(0, 5);
      } else {
        data = data.slice(0, 6);
      }

      setSearchResults(data);
    } catch (err) {
      setErrorMsg('Search fail ho gaya.');
    } finally {
      setIsSearching(false);
    }
  };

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
    guardianNotifiedRef.current = false;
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
    guardianNotifiedRef.current = false;
    if (isRingingRef.current) stopAlarm(false);
  };

  const currentModeObj = MODES.find((m) => m.id === mode);

  // ================= GUARDIAN SCREEN =================
  if (role === 'guardian') {
    return (
      <View style={[styles.guardianContainer, alarmActive && styles.alarmBackground]}>
        <View style={styles.roleSwitchBar}>
          <Pressable style={styles.roleBtn} onPress={() => { stopAlarm(false); setRole('traveler'); }}>
            <Text style={styles.roleText}>Traveler</Text>
          </Pressable>
          <Pressable style={[styles.roleBtn, styles.roleBtnActive]}>
            <Text style={styles.roleTextActive}>Guardian</Text>
          </Pressable>
        </View>

        <Text style={styles.guardianTitle}>Guardian Pickup Alarm</Text>

        {!joinedTrip ? (
          <View style={styles.guardianCard}>
            <Text style={styles.guardianLabel}>Traveler ka 6-digit Trip Code daalo:</Text>
            <TextInput
              style={styles.codeInput}
              placeholder="e.g. 482910"
              placeholderTextColor="#777"
              keyboardType="number-pad"
              maxLength={6}
              value={joinCodeInput}
              onChangeText={setJoinCodeInput}
            />
            <Pressable style={styles.joinBtn} onPress={handleJoinTrip}>
              <Text style={styles.joinBtnText}>Accept Pickup Alarm</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.guardianCard}>
            <Text style={styles.guardianStatus}>Active Trip: {joinedTrip.code}</Text>
            <Text style={styles.guardianDest}>Destination: {joinedTrip.destinationName}</Text>
            <Text style={styles.guardianSub}>
              {alarmActive
                ? 'TRAVELER STATION PAHUNCH GAYA HAI! PICKUP KE LIYE NIKLO!'
                : 'Aaram se so jao. Jaise hi traveler station ke paas aayega, alarm baj jayega.'}
            </Text>

            {alarmActive ? (
              <Pressable style={styles.stopButton} onPress={() => stopAlarm(true)}>
                <Text style={styles.stopButtonText}>UTH GAYA! STOP ALARM</Text>
              </Pressable>
            ) : (
              <Pressable style={styles.leaveBtn} onPress={() => setJoinedTrip(null)}>
                <Text style={styles.leaveBtnText}>Disconnect</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    );
  }

  // ================= TRAVELER SCREEN =================
  return (
    <View style={[styles.container, alarmActive && styles.alarmBackground]}>
      <View style={styles.topOverlay}>
        {/* Role Switcher */}
        <View style={styles.roleSwitchBar}>
          <Pressable style={[styles.roleBtn, styles.roleBtnActive]}>
            <Text style={styles.roleTextActive}>Traveler</Text>
          </Pressable>
          <Pressable style={styles.roleBtn} onPress={() => { stopAlarm(false); setRole('guardian'); }}>
            <Text style={styles.roleText}>Guardian</Text>
          </Pressable>
        </View>

        {/* Train / Bus / Metro */}
        <View style={styles.modeRow}>
          {MODES.map((m) => (
            <Pressable
              key={m.id}
              style={[styles.modeBtn, mode === m.id && styles.modeBtnActive]}
              onPress={() => handleModeChange(m)}
            >
              <Text style={[styles.modeText, mode === m.id && styles.modeTextActive]}>
                {m.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Search Bar */}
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
            {isSearching ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.searchBtnText}>Go</Text>}
          </Pressable>
        </View>

        {searchResults.length > 0 && (
          <View style={styles.resultsBox}>
            {searchResults.map((item) => (
              <Pressable key={item.place_id} style={styles.resultItem} onPress={() => handleSelectPlace(item)}>
                <Text style={styles.resultText} numberOfLines={2}>{item.display_name}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {/* Map */}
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
                <Marker coordinate={destination} title={destination.name} pinColor="red" />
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
            <Text style={styles.loadingText}>{errorMsg || 'GPS aur Map load ho raha hai...'}</Text>
          </View>
        )}
      </View>

      {/* Bottom Panel */}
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
              style={[styles.radiusBtn, radiusKm === km && styles.radiusBtnActive]}
              onPress={() => {
                setRadiusKm(km);
                isDismissedRef.current = false;
              }}
            >
              <Text style={[styles.radiusText, radiusKm === km && styles.radiusTextActive]}>
                {km} km
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Guardian Trip Code Button / Display */}
        {tripCode ? (
          <View style={styles.codeBadge}>
            <Text style={styles.codeBadgeText}>Guardian Trip Code: {tripCode}</Text>
          </View>
        ) : (
          <Pressable style={styles.shareBtn} onPress={handleCreateTrip}>
            <Text style={styles.shareBtnText}>Link Guardian (Generate Trip Code)</Text>
          </Pressable>
        )}

        {alarmActive && (
          <Pressable style={[styles.stopButton, { marginTop: 10 }]} onPress={() => stopAlarm(true)}>
            <Text style={styles.stopButtonText}>STATION AA GAYA! STOP ALARM</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#121212' },
  alarmBackground: { backgroundColor: '#b71c1c' },
  topOverlay: { position: 'absolute', top: 42, left: 15, right: 15, zIndex: 10 },
  roleSwitchBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(20,20,20,0.95)',
    borderRadius: 12,
    padding: 4,
    marginBottom: 8,
  },
  roleBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  roleBtnActive: { backgroundColor: '#2196f3' },
  roleText: { color: '#aaa', fontWeight: '600' },
  roleTextActive: { color: '#fff', fontWeight: 'bold' },
  modeRow: { flexDirection: 'row', backgroundColor: 'rgba(30,30,30,0.92)', borderRadius: 12, padding: 4, marginBottom: 8 },
  modeBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  modeBtnActive: { backgroundColor: '#4caf50' },
  modeText: { color: '#bbb', fontWeight: '600' },
  modeTextActive: { color: '#fff', fontWeight: 'bold' },
  searchRow: { flexDirection: 'row', backgroundColor: 'rgba(30,30,30,0.95)', borderRadius: 12, overflow: 'hidden' },
  searchInput: { flex: 1, color: '#fff', paddingHorizontal: 14, paddingVertical: 11, fontSize: 15 },
  searchBtn: { backgroundColor: '#4caf50', paddingHorizontal: 18, justifyContent: 'center', alignItems: 'center' },
  searchBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  resultsBox: { backgroundColor: '#1e1e1e', borderRadius: 12, marginTop: 6, maxHeight: 180, borderWidth: 1, borderColor: '#333' },
  resultItem: { padding: 12, borderBottomWidth: 1, borderBottomColor: '#2c2c2c' },
  resultText: { color: '#eee', fontSize: 14 },
  mapContainer: { flex: 1 },
  map: { width: '100%', height: '100%' },
  loadingBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: '#ffffff', fontSize: 16 },
  panel: { padding: 18, backgroundColor: '#1e1e1e', borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  hint: { color: '#ffffff', fontSize: 16, fontWeight: 'bold', textAlign: 'center', marginBottom: 12 },
  radiusRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  radiusBtn: { flex: 1, marginHorizontal: 4, paddingVertical: 9, borderRadius: 10, backgroundColor: '#2c2c2c', alignItems: 'center' },
  radiusBtnActive: { backgroundColor: '#4caf50' },
  radiusText: { color: '#cccccc', fontWeight: '600' },
  radiusTextActive: { color: '#ffffff', fontWeight: 'bold' },
  shareBtn: { backgroundColor: '#2196f3', paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
  shareBtnText: { color: '#fff', fontSize: 15, fontWeight: 'bold' },
  codeBadge: { backgroundColor: '#1565c0', paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  codeBadgeText: { color: '#fff', fontSize: 17, fontWeight: 'bold', letterSpacing: 1 },
  stopButton: { backgroundColor: '#ff5252', paddingVertical: 15, borderRadius: 12, alignItems: 'center', width: '100%' },
  stopButtonText: { color: '#ffffff', fontSize: 16, fontWeight: 'bold' },
  guardianContainer: { flex: 1, backgroundColor: '#121212', padding: 20, paddingTop: 55 },
  guardianTitle: { color: '#fff', fontSize: 24, fontWeight: 'bold', textAlign: 'center', marginTop: 25, marginBottom: 25 },
  guardianCard: { backgroundColor: '#1e1e1e', padding: 25, borderRadius: 16, alignItems: 'center' },
  guardianLabel: { color: '#ccc', fontSize: 15, marginBottom: 12 },
  codeInput: {
    backgroundColor: '#2c2c2c',
    color: '#fff',
    fontSize: 26,
    fontWeight: 'bold',
    letterSpacing: 6,
    textAlign: 'center',
    width: '100%',
    paddingVertical: 14,
    borderRadius: 12,
    marginBottom: 18,
  },
  joinBtn: { backgroundColor: '#4caf50', paddingVertical: 14, borderRadius: 12, width: '100%', alignItems: 'center' },
  joinBtnText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  guardianStatus: { color: '#4caf50', fontSize: 20, fontWeight: 'bold', marginBottom: 8 },
  guardianDest: { color: '#fff', fontSize: 16, marginBottom: 15 },
  guardianSub: { color: '#bbb', fontSize: 14, textAlign: 'center', marginBottom: 20, lineHeight: 20 },
  leaveBtn: { backgroundColor: '#333', paddingVertical: 12, paddingHorizontal: 30, borderRadius: 10 },
  leaveBtnText: { color: '#fff', fontWeight: '600' },
});