/*
 * ArMAPS catalog. Each layer:
 *   id          unique key
 *   title       label shown to the user
 *   layer       WMS layer name (or GIBS product for WMTS)
 *   wms         WMS endpoint (default INEGI_WMS)
 *   wmts        WMTS tile template; "{time}" is replaced by yesterday's date (UTC)
 *   format, transparent, version, crs   WMS options
 *   keywords    extra search terms
 *   minZoom     hidden below this zoom (the list shows "Acércate")
 *   sld         SLD_BODY sent with each WMS request, to replace the service's own style
 *   unavailable reason shown instead of a checkbox
 *   kind        "rgna": point layer drawn in the browser from INEGI's RGNA service (rgna.js);
 *               `stations` picks "active" (current + cooperative) or "historic"
 * A group with `dynamic: "mdm61"` is filled at runtime from INEGI's GetCapabilities.
 */

export const INEGI_WMS = "https://gaia.inegi.org.mx/geoserver/wms";
export const INEGI_MDM61_WMS = "https://gaia.inegi.org.mx/NLB/tunnel/wms/wms61?";
const GIBS_WMS = "https://gibs.earthdata.nasa.gov/wms/epsg3857/all/wms.cgi";
const TERRESTRIS_WMS = "https://ows.terrestris.de/osm/service";

const IDEFOR_WMS = "https://idefor.cnf.gob.mx/geoserver/ows";

// Contorno visible sobre satélite y calles; el nombre del núcleo, desde zoom 12 (1:200,000).
const EJIDOS_SLD = `<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc"><NamedLayer><Name>geonode:nuc_agra_wgs84</Name><UserStyle><FeatureTypeStyle>
<Rule><PolygonSymbolizer><Fill><CssParameter name="fill">#e0562b</CssParameter><CssParameter name="fill-opacity">0.08</CssParameter></Fill><Stroke><CssParameter name="stroke">#e0562b</CssParameter><CssParameter name="stroke-width">1.6</CssParameter></Stroke></PolygonSymbolizer></Rule>
<Rule><MaxScaleDenominator>200000</MaxScaleDenominator><TextSymbolizer><Label><ogc:PropertyName>NOM_NUC</ogc:PropertyName></Label><Font><CssParameter name="font-family">SansSerif</CssParameter><CssParameter name="font-size">11</CssParameter><CssParameter name="font-weight">bold</CssParameter></Font><LabelPlacement><PointPlacement><AnchorPoint><AnchorPointX>0.5</AnchorPointX><AnchorPointY>0.5</AnchorPointY></AnchorPoint></PointPlacement></LabelPlacement><Halo><Radius>2</Radius><Fill><CssParameter name="fill">#ffffff</CssParameter></Fill></Halo><Fill><CssParameter name="fill">#7a2a10</CssParameter></Fill><VendorOption name="autoWrap">110</VendorOption></TextSymbolizer></Rule>
</FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>`.replace(/\n/g, "");

export const CATALOG = [
  {
    source: "Capas INEGI",
    groups: [
      { name: "Mapa Digital v6.1", dynamic: "mdm61", layers: [] },
      {
        name: "Topografía y relieve",
        layers: [
          { id: "inegi-agua50", title: "Cuerpos de agua 1:50k", layer: "espaciomapas:c_cuerpo_agua50_a_vw", keywords: "hidrografia lagos presas" },
          { id: "inegi-hidro", title: "Hidrografía", layer: "pi_usv_7:cuerpo_agua", keywords: "rios agua" }
        ]
      },
      {
        name: "Infraestructura",
        layers: [
          { id: "inegi-carreteras", title: "Carreteras", layer: "pi_rnc:carreteras", keywords: "red nacional caminos vias" },
          { id: "inegi-vialidades", title: "Vialidades", layer: "pi_rnc:vialidades", keywords: "calles" },
          { id: "inegi-caminos", title: "Caminos", layer: "pi_rnc:caminos", keywords: "brechas veredas" },
          { id: "inegi-estaciones-fc", title: "Estaciones ferroviarias", layer: "pi_rnc:estacion_ferrocarril", keywords: "tren ferrocarril" },
          { id: "inegi-terminales-fc", title: "Terminales ferroviarias", layer: "pi_rnc:terminal_ferroviaria", keywords: "tren ferrocarril" },
          { id: "inegi-carreteras50", title: "Carreteras 1:50k", layer: "espaciomapas:c_carretera50_l_vw", keywords: "vias" }
        ]
      },
      {
        name: "Territorio y población",
        layers: [{ id: "inegi-localidades", title: "Localidades urbanas", layer: "pi_rnc:localidades_urbanas", keywords: "ciudades pueblos" }]
      },
      {
        name: "Vegetación",
        layers: [{ id: "inegi-bosques", title: "Bosques", layer: "pi_usv_7:bosques", keywords: "uso de suelo forestal" }]
      }
    ]
  },
  {
    source: "Geodesia",
    groups: [
      {
        name: "RGNA · INEGI",
        layers: [
          {
            id: "rgna-vigentes", title: "Estaciones RGNA vigentes", kind: "rgna", stations: "active",
            keywords: "red geodesica nacional activa gnss gps cors estaciones base fijas rinex itrf2008 epoca 2010.0 cooperativas"
          },
          {
            id: "rgna-historicas", title: "Estaciones RGNA históricas", kind: "rgna", stations: "historic",
            keywords: "red geodesica nacional activa retiradas reubicadas icmx culc itrf2008 epoca 2010.0"
          }
        ]
      }
    ]
  },
  {
    source: "Divisiones",
    groups: [
      {
        name: "División política",
        layers: [
          { id: "inegi-estados", title: "Entidades federativas", layer: "pi_rnc:areas_geoestadisticas_estatales", keywords: "estados limites" },
          { id: "inegi-municipios", title: "Municipios", layer: "bd_geo_cpv2025:municipios", keywords: "limites municipales censo 2025" },
          { id: "inegi-municipios-nombres", title: "Nombres de municipios", layer: "pi_rnc:areas_geoestadisticas_municipales_label", keywords: "etiquetas" }
        ]
      },
      {
        name: "Núcleos agrarios · RAN / CONAFOR",
        layers: [
          {
            id: "ran-ejidos", title: "Ejidos y comunidades certificados (2021)", layer: "geonode:nuc_agra_wgs84", wms: IDEFOR_WMS,
            format: "image/png8", minZoom: 8, sld: EJIDOS_SLD, keywords: "ejidal comunal nucleo agrario registro agrario nacional procede perimetral parcela"
          }
        ]
      },
      {
        name: "Cuadrículas cartográficas",
        layers: [
          { id: "conabio-250k", title: "Mapa 1:250,000 · mosaico CONABIO", layer: "cnb:mosaico250kinegigw", wms: "http://geoportal.conabio.gob.mx/geoserver/ows", keywords: "carta topografica conabio" },
          { id: "grid-50k", title: "Cuadrícula 1:50,000", unavailable: "No publicada como WMS" },
          { id: "grid-10k", title: "Cuadrícula 1:10,000", unavailable: "No publicada como WMS" }
        ]
      }
    ]
  },
  {
    source: "Imágenes satelitales",
    groups: [
      {
        name: "NASA GIBS",
        layers: [
          { id: "gibs-terra-true", title: "MODIS Terra · color verdadero", layer: "MODIS_Terra_CorrectedReflectance_TrueColor", wms: GIBS_WMS, format: "image/jpeg", transparent: false, keywords: "satelite nasa diario" },
          { id: "gibs-terra-367", title: "MODIS Terra · bandas 3-6-7", layer: "MODIS_Terra_CorrectedReflectance_Bands367", wms: GIBS_WMS, format: "image/jpeg", transparent: false, keywords: "satelite nasa nieve agua" },
          { id: "gibs-fires", title: "Anomalías térmicas · incendios", layer: "MODIS_Terra_Thermal_Anomalies_All", wms: GIBS_WMS, keywords: "fuego incendios calor nasa" },
          { id: "gibs-viirs", title: "VIIRS Suomi NPP · color verdadero", layer: "VIIRS_SNPP_CorrectedReflectance_TrueColor", wms: GIBS_WMS, format: "image/jpeg", transparent: false, keywords: "satelite nasa diario" }
        ]
      }
    ]
  },
  {
    source: "Topografía externa",
    groups: [
      {
        name: "terrestris / SRTM",
        layers: [
          { id: "terrestris-topo", title: "Mapa topográfico", layer: "TOPO-WMS", wms: TERRESTRIS_WMS, keywords: "osm curvas" },
          { id: "terrestris-hillshade", title: "SRTM 30 · sombreado coloreado", layer: "SRTM30-Colored-Hillshade", wms: TERRESTRIS_WMS, keywords: "relieve elevacion dem" },
          { id: "terrestris-srtm", title: "SRTM 30 · relieve coloreado", layer: "SRTM30-Colored", wms: TERRESTRIS_WMS, keywords: "relieve elevacion dem" }
        ]
      }
    ]
  },
  {
    source: "Capas teseladas",
    groups: [
      {
        name: "NASA GIBS",
        layers: [
          {
            id: "gibs-wmts-terra",
            title: "MODIS Terra · color verdadero",
            layer: "MODIS_Terra_CorrectedReflectance_TrueColor",
            wmts: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/{time}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg",
            transparent: false,
            keywords: "satelite nasa teselas"
          }
        ]
      }
    ]
  }
];

export const BASEMAPS = [
  { id: "streets", label: "Calles", url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", options: { maxZoom: 19, attribution: "&copy; OpenStreetMap" } },
  { id: "light", label: "Claro", url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", options: { maxZoom: 16, attribution: "Tiles &copy; Esri" } },
  { id: "dark", label: "Oscuro", url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", options: { maxZoom: 16, attribution: "Tiles &copy; Esri" } },
  { id: "satellite", label: "Satélite", url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", options: { maxZoom: 19, attribution: "Tiles &copy; Esri" } },
  { id: "topographic", label: "Topográfico", url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", options: { maxZoom: 19, attribution: "Tiles &copy; Esri" } },
  { id: "terrain", label: "Relieve", url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", options: { maxZoom: 17, attribution: "OpenTopoMap" } }
];
