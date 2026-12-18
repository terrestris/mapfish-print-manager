const path = require('path');

module.exports = {
  entry: {
    'print-manager-v2-example': './example/print-manager-v2-example.js',
    'print-manager-v3-example': './example/print-manager-v3-example.js'
  },

  output: {
    path: path.join(__dirname, 'build/examples'),
    filename: '[name].js'
  },

  module: {
    rules: [{
      // GeoStyler 5's published ESM uses extensionless imports.
      test: /\.m?js$/,
      include: path.dirname(require.resolve('geostyler-openlayers-parser')),
      resolve: { fullySpecified: false }
    }, {
      test: /\.[jt]s?$/,
      exclude: /node_modules/,
      use: [
        {
          loader: 'babel-loader'
        }
      ]
    }, {
      test: /\.css$/i,
      use: [
        'style-loader',
        'css-loader'
      ]
    }]
  },
  resolve: {
    // Examples import TS sources.
    alias: {
      [path.join(__dirname, 'src/renderer/inkmap.js')]: path.join(__dirname, 'dist/renderer/inkmap.js')
    },
    extensions: ['.ts', '.js']
  }
};
