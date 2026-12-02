import React, { useEffect } from 'react';
import { StyleSheet, Alert, AppRegistry } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native'; // FIXED: Added import
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import messaging from '@react-native-firebase/messaging';

// --- ALL YOUR PAGE IMPORTS ---
import { Home } from './pages/Home';
import { Request } from './pages/Request';
import { CodeValidation, HSignup } from './pages/HSignup';
import { Login } from './pages/Login';
import { Fulltime } from './pages/request_type/fulltime';
import { SelectApartment } from './pages/request_type/partime/selectApartment';
import { SelectChores } from './pages/request_type/partime/selectChores';
import { PartDetails } from './pages/request_type/partime/PartDetails';
import { Signup } from './pages/Signup';
import { Guarantor } from './Guarantor/Guarantor';
import { HousehelpDashboard } from './Dashboard/HDashboard';
import { CSignup, CodeValidation2 } from './pages/CSignup';
import { ClientDashboard } from './Dashboard/CDashboard';
import { AdminDashboard } from './Dashboard/AdminDashboard';
import { Profile } from './Dashboard/CDASHBOARD/Profile';
import { Csettings } from './Dashboard/CDASHBOARD/Settings';
import { MakeRequest } from './Dashboard/CDASHBOARD/Makerequest';
import { Arriving } from './Dashboard/CDASHBOARD/Arriving';
import { RequestConfirmation } from './Dashboard/CDASHBOARD/ConfirmingRequest';
import { HousehelpList, HousehelpDetail } from './Dashboard/CDASHBOARD/Househelplist';
import { HPartimeRequest } from './Dashboard/HDASHBOARD/HPartimeRequest';
import { CStartJob } from './Dashboard/CDASHBOARD/StartJob';
import { HcurrentJob } from './Dashboard/HDASHBOARD/HcurrentJob';
import { AwaitingConfirmationScreen } from './Dashboard/HDASHBOARD/AwaitingConfirmation';
import { HStartJob } from './Dashboard/HDASHBOARD/HStartJob';
import { ReferAndEarn } from './Dashboard/CDASHBOARD/ReferandEarn';
import { CMappage } from './Dashboard/CDASHBOARD/CMappage';
import { CcompletedJobs } from './Dashboard/CDASHBOARD/CcompletedJobs';
import { CFulltimelivein, CFulltimeliveout, CFulltimeSelection } from './Dashboard/CDASHBOARD/Cfulltime';
import { CmyFulltime } from './Dashboard/CDASHBOARD/CmyFulltime';
import { CSalaryHistory } from './Dashboard/CDASHBOARD/CSalaryHistory';
import { Hfulltime } from './Dashboard/HDASHBOARD/Hfulltime';
import { Hprofile } from './Dashboard/HDASHBOARD/Hprofile';
import { HappliedJobs } from './Dashboard/HDASHBOARD/HappliedJobs';
import { Hwallet } from './wallets/Hwallet';
import { Cwallet } from './wallets/Cwallet';
import notifee, { AndroidImportance, AndroidVisibility, EventType } from '@notifee/react-native';
import { store } from './store';

// --- APP CONFIG ---
import { name as appName } from './app.json';

const Stack = createNativeStackNavigator();

// FIXED: Created the global remote-control reference for navigation tree handles
const navigationRef = createNavigationContainerRef();

// 1. BACKGROUND HANDLER (Must stay outside the component)
messaging().setBackgroundMessageHandler(async remoteMessage => {
  console.log('Message handled in the background!', remoteMessage);
  return Promise.resolve();
});

const navigateFromNotification = (remoteMessage, contextMessage) => {
  console.log(`Notification handled via: ${contextMessage}`, remoteMessage.data);
  
  if (remoteMessage?.data?.screen) {
    const targetScreen = remoteMessage.data.screen; 
    const targetJobId = remoteMessage.data.jobId;

    if (navigationRef.isReady()) {
      navigationRef.navigate(targetScreen, { jobId: targetJobId });
    } else {
      setTimeout(() => {
        if (navigationRef.isReady()) {
          navigationRef.navigate(targetScreen, { jobId: targetJobId });
        }
      }, 800);
    }
  }
};
const JOBS_CHANNEL = 'jobs_v2';
// Creates the channel the server points at
async function setupNotifications() {
  await notifee.requestPermission(); // needed on Android 13+ and iOS
  // Android freezes a channel's sound/vibration once it exists, so changes need a NEW id.
  // Keep this id in sync with channelId in HousehelpBackend.app/Server.mjs.
  await notifee.deleteChannel('jobs').catch(() => {});
  await notifee.createChannel({
    id: JOBS_CHANNEL,
    name: 'Job alerts',
    importance: AndroidImportance.HIGH,
    sound: 'default',
    vibration: true,
    vibrationPattern: [300, 500, 300, 500],
    lights: true,
    visibility: AndroidVisibility.PUBLIC,
    bypassDnd: false,
  });
}

// Required by Notifee when a notification is pressed in the background (no-op is fine)
notifee.onBackgroundEvent(async () => {});

const MyStack = () => {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}> 
      <Stack.Screen name="Home" component={Home} />
      <Stack.Screen name="Request" component={Request} />
      <Stack.Screen name="HSignup" component={HSignup} />
      <Stack.Screen name="login" component={Login} />
      <Stack.Screen name="partime" component={SelectApartment} />
      <Stack.Screen name="fulltime" component={Fulltime} />
      <Stack.Screen name="selectchores" component={SelectChores} />
      <Stack.Screen name="Partdetails" component={PartDetails} />
      <Stack.Screen name="Signup" component={Signup} />
      <Stack.Screen name="Guarantor" component={Guarantor} />
      <Stack.Screen name="codevalidation" component={CodeValidation} />
      <Stack.Screen name="CSignup" component={CSignup} />
      <Stack.Screen name="codevalidation2" component={CodeValidation2} />
      <Stack.Screen name="hdashboard" component={HousehelpDashboard} />
      <Stack.Screen name="cdashboard" component={ClientDashboard} />
      <Stack.Screen name="admin" component={AdminDashboard} />
      <Stack.Screen name="cprofile" component={Profile} />
      <Stack.Screen name="csettings" component={Csettings} />
      <Stack.Screen name="cmakerequest" component={MakeRequest} />
      <Stack.Screen name="arriving" component={Arriving} />
      <Stack.Screen name="requestconfirmation" component={RequestConfirmation} />
      <Stack.Screen name="cHousehelplist" component={HousehelpList} />
      <Stack.Screen name="HousehelpDetail" component={HousehelpDetail} />
      <Stack.Screen name="hpartime" component={HPartimeRequest} />
      <Stack.Screen name="cstartjob" component={CStartJob} />
      <Stack.Screen name="hstartjob" component={HStartJob} />
      <Stack.Screen name="hcurrentjob" component={HcurrentJob} />
      <Stack.Screen name="awaitingconfirmation" component={AwaitingConfirmationScreen} />
      <Stack.Screen name="referandearn" component={ReferAndEarn} />
      <Stack.Screen name="cmappage" component={CMappage} />
      <Stack.Screen name="ccompletedjobs" component={CcompletedJobs} />
      <Stack.Screen name="cfulltimelivein" component={CFulltimelivein} />
      <Stack.Screen name="cfulltimeliveout" component={CFulltimeliveout} />
      <Stack.Screen name="cfulltimeselection" component={CFulltimeSelection} />
      <Stack.Screen name="cmyfulltime" component={CmyFulltime} />
      <Stack.Screen name="csalaryhistory" component={CSalaryHistory} />
      <Stack.Screen name="hfulltime" component={Hfulltime} />
      <Stack.Screen name="hprofile" component={Hprofile} />
      <Stack.Screen name="happliedjobs" component={HappliedJobs} />
      <Stack.Screen name="hwallet" component={Hwallet} />
      <Stack.Screen name="cwallet" component={Cwallet} />
    </Stack.Navigator>
  );
};

export default function App() {
useEffect(() => {
  store.hydrate(); // restore the saved session into the global store
  setupNotifications();

  // FOREGROUND: show a real notification (with sound) instead of an Alert
  const unsubscribeForeground = messaging().onMessage(async remoteMessage => {
    await notifee.displayNotification({
      title: remoteMessage.notification?.title || 'Notification',
      body: remoteMessage.notification?.body || 'New message received',
      data: remoteMessage.data,
      android: {
        channelId: JOBS_CHANNEL,
        importance: AndroidImportance.HIGH,
        vibrationPattern: [300, 500, 300, 500],
        sound: 'default',
        pressAction: { id: 'default' },
      },
      ios: { sound: 'default' },
    });
  });

  // Tap on a notification that Notifee displayed while the app was open
  const unsubscribeNotifee = notifee.onForegroundEvent(({ type, detail }) => {
    if (type === EventType.PRESS) {
      navigateFromNotification({ data: detail.notification?.data }, 'Foreground Notifee Press');
    }
  });

  // BACKGROUND: app minimized, system tray notification tapped
  const unsubscribeBackgroundClick = messaging().onNotificationOpenedApp(remoteMessage => {
    navigateFromNotification(remoteMessage, 'Background Notification Click');
  });

  // KILLED: app launched by tapping a notification
  messaging()
    .getInitialNotification()
    .then(remoteMessage => {
      if (remoteMessage) navigateFromNotification(remoteMessage, 'Killed App Launch Click');
    });

  return () => {
    unsubscribeForeground();
    unsubscribeNotifee();
    unsubscribeBackgroundClick();
  };
}, []);

  return (
    // FIXED: Attached the navigation reference link pointer onto the main layout shell boundary container
    <NavigationContainer ref={navigationRef}>
      <StatusBar style="auto" />
      <MyStack />
    </NavigationContainer>
  );
}

AppRegistry.registerComponent(appName, () => App);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
});