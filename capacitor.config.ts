// Three Android apps from one project: APP=main (default) → MyVoteHub, APP=admin → MyVoteHub Admin, APP=auditions → MyVoteHub Auditions.
import type { CapacitorConfig } from '@capacitor/cli';

const APP = process.env.APP || 'main';
const META = {
  main: { id: 'com.myvotehub.app', name: 'MyVoteHub', dir: 'build/main', path: 'android' },
  admin: { id: 'com.myvotehub.admin', name: 'MyVoteHub Admin', dir: 'build/admin', path: 'android-admin' },
  auditions: { id: 'com.myvotehub.auditions', name: 'MyVoteHub Auditions', dir: 'build/auditions', path: 'android-auditions' },
}[APP]!;

const config: CapacitorConfig = {
  appId: META.id,
  appName: META.name,
  webDir: META.dir,
  android: {
    path: META.path,
    backgroundColor: '#1d43d8',
  },
  plugins: {
    SplashScreen: { launchShowDuration: 1500, launchAutoHide: true, backgroundColor: '#1d43d8', androidScaleType: 'CENTER_CROP', showSpinner: false },
    StatusBar: { backgroundColor: '#1d43d8', style: 'DARK' },
  },
};

export default config;
