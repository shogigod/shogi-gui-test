// Web entry point: mount the React Native app through react-native-web.
import { AppRegistry } from "react-native-web";
import App from "../App";
import { name as appName } from "../app.json";

const rootTag = document.getElementById("root");
if (!rootTag) throw new Error("missing #root element");

AppRegistry.registerComponent(appName, () => App);
AppRegistry.runApplication(appName, { rootTag });
