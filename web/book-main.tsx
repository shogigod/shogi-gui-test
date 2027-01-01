// Book viewer demo entry: mount the book demo page.
import { AppRegistry } from "react-native-web";
import BookDemo from "../src/BookDemo";

const rootTag = document.getElementById("root");
if (!rootTag) throw new Error("missing #root element");

AppRegistry.registerComponent("shogigod-book-demo", () => BookDemo);
AppRegistry.runApplication("shogigod-book-demo", { rootTag });
