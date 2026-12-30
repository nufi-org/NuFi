const React = require("react");
const icons = require("@expo/vector-icons");
const Component = icons.Ionicons || ((props) => React.createElement("Ionicons", props));
module.exports = Component;
module.exports.__esModule = true;
module.exports.default = Component;
