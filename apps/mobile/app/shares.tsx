import { Redirect } from 'expo-router';

/** The app does not handle shares. This old screen now returns to the home screen. */
export default function Shares() { return <Redirect href="/" />; }
