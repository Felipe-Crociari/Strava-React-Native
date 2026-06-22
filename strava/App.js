import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, ScrollView, Alert, SafeAreaView, Platform } from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';

let MapView, Polyline;
if (Platform.OS !== 'web') {
  const Maps = require('react-native-maps');
  MapView = Maps.default;
  Polyline = Maps.Polyline;
}

const calculateDistance = (coord1, coord2) => {
  const toRad = (value) => (value * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(coord2.latitude - coord1.latitude);
  const dLon = toRad(coord2.longitude - coord1.longitude);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(coord1.latitude)) * Math.cos(toRad(coord2.latitude)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const formatTime = (seconds) => {
  const hrs = Math.floor(seconds / 3600).toString().padStart(2, '0');
  const mins = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
  const secs = (seconds % 60).toString().padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
};

export default function App() {
  const [location, setLocation] = useState(null);
  const [coords, setCoords] = useState([]);
  const [isTracking, setIsTracking] = useState(false);
  const [distance, setDistance] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [history, setHistory] = useState([]);

  const mapRef = useRef(null);
  const timerRef = useRef(null);
  const subscriptionRef = useRef(null);

  useEffect(() => {
    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        const msg = 'Precisamos de acesso à localização para o app funcionar.';
        Platform.OS === 'web' ? window.alert(msg) : Alert.alert('Permissão negada', msg);
        return;
      }
      let initialLocation = await Location.getCurrentPositionAsync({});
      setLocation(initialLocation.coords);
      
      const savedHistory = await AsyncStorage.getItem('@strava_activities');
      if (savedHistory) setHistory(JSON.parse(savedHistory));
    })();
  }, []);

  useEffect(() => {
    if (isTracking) {
      timerRef.current = setInterval(() => {
        setSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      clearInterval(timerRef.current);
    }
    return () => clearInterval(timerRef.current);
  }, [isTracking]);

  const startTracking = async () => {
    setIsTracking(true);
    setDistance(0);
    setSeconds(0);
    setCoords([]);

    subscriptionRef.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 5 },
      (locationData) => {
        const newCoord = locationData.coords;
        setLocation(newCoord);
        
        setCoords((currentCoords) => {
          if (currentCoords.length > 0) {
            const lastCoord = currentCoords[currentCoords.length - 1];
            const distAdded = calculateDistance(lastCoord, newCoord);
            setDistance((prevDist) => prevDist + distAdded);
          }
          return [...currentCoords, newCoord];
        });

        if (Platform.OS !== 'web') {
          mapRef.current?.animateToRegion({
            latitude: newCoord.latitude,
            longitude: newCoord.longitude,
            latitudeDelta: 0.005,
            longitudeDelta: 0.005,
          }, 1000);
        }
      }
    );
  };

  const stopTracking = async () => {
    setIsTracking(false);
    if (subscriptionRef.current) subscriptionRef.current.remove();

    if (distance > 0 || seconds > 0) {
      const newActivity = {
        id: Date.now().toString(),
        date: new Date().toLocaleDateString('pt-BR'),
        distance: (distance / 1000).toFixed(2),
        duration: formatTime(seconds),
        pace: distance > 0 ? ((seconds / 60) / (distance / 1000)).toFixed(2) : '0.00'
      };

      const updatedHistory = [newActivity, ...history];
      setHistory(updatedHistory);
      await AsyncStorage.setItem('@strava_activities', JSON.stringify(updatedHistory));
      
      const msg = 'Seu treino foi registrado com sucesso!';
      Platform.OS === 'web' ? window.alert(msg) : Alert.alert('Atividade Salva!', msg);
    }
  };

  const clearHistory = async () => {
    setHistory([]);
    await AsyncStorage.removeItem('@strava_activities');
  };

  if (!location) {
    return <View style={styles.loading}><Text>Carregando localização...</Text></View>;
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.dashboard}>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>DISTÂNCIA</Text>
          <Text style={styles.statValue}>{(distance / 1000).toFixed(2)} km</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>TEMPO</Text>
          <Text style={styles.statValue}>{formatTime(seconds)}</Text>
        </View>
      </View>

      {Platform.OS === 'web' ? (
        <View style={styles.webMapFallback}>
          <Text style={styles.webMapTitle}>🗺️ Modo Web Ativo</Text>
          <Text style={styles.webMapText}>Mapas interativos nativos não suportados no navegador.</Text>
          <Text style={styles.webMapCoords}>
            Sua posição: {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}
          </Text>
          {isTracking && <Text style={styles.webMapText}>Rastreando movimento...</Text>}
        </View>
      ) : (
        <MapView
          ref={mapRef}
          style={styles.map}
          initialRegion={{
            latitude: location.latitude,
            longitude: location.longitude,
            latitudeDelta: 0.005,
            longitudeDelta: 0.005,
          }}
          showsUserLocation
        >
          {coords.length > 0 && <Polyline coordinates={coords} strokeWidth={6} strokeColor="#FC5200" />}
        </MapView>
      )}

      <View style={styles.controlPanel}>
        {!isTracking ? (
          <TouchableOpacity style={styles.startButton} onPress={startTracking}>
            <Text style={styles.buttonText}>INICIAR ATIVIDADE</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.stopButton} onPress={stopTracking}>
            <Text style={styles.buttonText}>PARAR E SALVAR</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.historyContainer}>
        <View style={styles.historyHeader}>
          <Text style={styles.historyTitle}>Suas Atividades</Text>
          {history.length > 0 && (
            <TouchableOpacity onPress={clearHistory}>
              <Text style={styles.clearText}>Limpar</Text>
            </TouchableOpacity>
          )}
        </View>
        
        <ScrollView style={styles.historyList}>
          {history.length === 0 ? (
            <Text style={styles.emptyText}>Nenhuma atividade registrada ainda.</Text>
          ) : (
            history.map((item) => (
              <View key={item.id} style={styles.historyCard}>
                <Text style={styles.cardDate}>{item.date} - Corrida/Pedal</Text>
                <View style={styles.cardStats}>
                  <Text style={styles.cardStatTxt}>Dist: {item.distance} km</Text>
                  <Text style={styles.cardStatTxt}>Tempo: {item.duration}</Text>
                  <Text style={styles.cardStatTxt}>Pace: {item.pace} min/km</Text>
                </View>
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F4F4' },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  dashboard: { flexDirection: 'row', backgroundColor: '#1E1E24', paddingVertical: 15 },
  statBox: { flex: 1, alignItems: 'center' },
  statLabel: { color: '#999', fontSize: 12, fontWeight: 'bold' },
  statValue: { color: '#FFF', fontSize: 24, fontWeight: 'bold', marginTop: 5 },
  map: { flex: 2 },
  webMapFallback: { flex: 2, backgroundColor: '#E0E0E0', justifyContent: 'center', alignItems: 'center', padding: 20 },
  webMapTitle: { fontSize: 20, fontWeight: 'bold', marginBottom: 10 },
  webMapText: { color: '#555', textAlign: 'center', marginBottom: 10 },
  webMapCoords: { fontSize: 16, color: '#FC5200', fontWeight: 'bold' },
  controlPanel: { alignItems: 'center', paddingVertical: 15, backgroundColor: '#FFF' },
  startButton: { backgroundColor: '#FC5200', paddingHorizontal: 40, paddingVertical: 15, borderRadius: 25 },
  stopButton: { backgroundColor: '#333', paddingHorizontal: 40, paddingVertical: 15, borderRadius: 25 },
  buttonText: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  historyContainer: { flex: 1.5, backgroundColor: '#FFF', padding: 15 },
  historyHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  historyTitle: { fontSize: 18, fontWeight: 'bold', color: '#333' },
  clearText: { color: '#999', fontWeight: 'bold' },
  historyList: { flex: 1 },
  emptyText: { color: '#999', textAlign: 'center', marginTop: 20 },
  historyCard: { backgroundColor: '#F9F9F9', padding: 12, borderRadius: 8, marginBottom: 10, borderWidth: 1, borderColor: '#EEE' },
  cardDate: { fontWeight: 'bold', color: '#FC5200', marginBottom: 5 },
  cardStats: { flexDirection: 'row', justifyContent: 'space-between' },
  cardStatTxt: { color: '#555', fontSize: 13 }
});