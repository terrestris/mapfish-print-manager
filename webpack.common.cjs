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
      // These published packages use extensionless ESM imports.
      test: /\.m?js$/,
      include: [
        path.dirname(require.resolve('geostyler-openlayers-parser')),
        path.dirname(require.resolve('geostyler-legend')),
        path.dirname(require.resolve('@camptocamp/inkmap/package.json'))
      ],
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
    extensions: ['.ts', '.js']
  }
};
