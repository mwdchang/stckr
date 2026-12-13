/**
 * Stckr is really simple single column grid with drag and drop
 * interactions.
 *
 * Requires D3 v7+
 */
function Stckr(element, config) {
  this.element = element;
  this.stack = [];
  this.baseHeight = 0;
  this.enabled = false;

  /*** configuration settings ***/
  config = config || {};
  this.useDragHandle = config.useDragHandle || false;
  this.weightThreshold = config.weightThreshold || 0;
  this.dragEndFn = config.dragEndFn || function() {};

  /*** Helper functions ***/
  this.getById = (id) => {
    return this.stack.find((t) => t.trackId === id);
  };
  this.getByOrder = (i) => {
    return this.stack.find((t) => t.order === i);
  };
  this.getIndex = (id) => {
    return this.stack.findIndex((t) => t.trackId === id);
  };

  // Measure the content box so the widget works regardless of box-sizing
  this.width = () => {
    var node = this.element.node();
    var style = window.getComputedStyle(node);
    return node.clientWidth -
      parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  };
  this.height = () => {
    var node = this.element.node();
    var style = window.getComputedStyle(node);
    return node.clientHeight -
      parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  };
}


/**
 * Recalulcate the next position
 */
Stckr.prototype.recalc = function() {
  var height = this.height();
  var totalWeight = 1;

  if (this.stack.length > 0) {
    totalWeight = this.stack
      .map(function(t) { return t.weight; })
      .reduce(function(a, b) { return a+b; });
  }

  if (this.weightThreshold === 0) {
    this.baseHeight = height / totalWeight;
  } else {
    this.baseHeight = height / this.weightThreshold;
  }

  var start = parseFloat(this.element.style('padding-top')) || 0;

  // Copy before sorting so the stack itself keeps its insertion order
  this.stack.slice()
    .sort(function(a, b) { return a.order - b.order; })
    .forEach((track) => {
      track.height = track.weight * this.baseHeight;
      if (track.active === false) {
        track.sy = start;
      }
      start += track.weight * this.baseHeight;
    });
};


Stckr.prototype.setWeightThreshold = function(weightThreshold) {
  this.disable();
  this.weightThreshold = weightThreshold || 0;
  this._bind();
  this.enable();
};

/**
 * Modify the weight of a single track by track id
 */
Stckr.prototype.modifyTrackWeight = function(id, weight) {
  this.disable();
  var track = this.getById(id);
  track.weight = weight;
  this._bind();
  this.enable();
};


/**
 * Reassign the stacking orders
 */
Stckr.prototype.modifyOrders = function(orders) {
  var _this = this;
  _this.disable();
  orders.forEach(function(o) {
    _this.getById(o.trackId).order = o.order;
  });
  _this._bind();
  _this.enable();
};

/**
 * Add a new track to the bottom of the stack*/
Stckr.prototype.addTrack = function(labelStr) {
  this.disable();
  var maxId = -1;
  for (var i=0; i < this.stack.length; i++) {
    if (this.stack[i].trackId > maxId) {
      maxId = this.stack[i].trackId;
    }
  }
  this.stack.push({
    trackId: ++maxId,
    order: this.stack.length,
    dy: 0,
    active: false,
    weight: 1.0
  });

  var t = this.element.append('div').classed('track', true).text(labelStr || null);
  if (this.useDragHandle === true) {
    t.append('div').classed('track-handle', true);
  }

  this._bind();
  this.enable();
};


Stckr.prototype.removeTrack = function(id) {
  if (this.stack.length <= 0) return;
  this.disable();

  var toRemove = this.element.selectAll('.track').filter((t) => { return t.trackId === id; });

  this.stack.forEach(function(s) {
    if (s.order > toRemove.datum().order) s.order --;
  });
  toRemove.remove();

  var idx = this.getIndex(id);

  this.stack.splice(idx, 1);
  this._bind();
  this.enable();
};


/**
 * Rebinds the stack data structure to the DOM
 */
Stckr.prototype._bind = function() {
  var width = this.width();
  this.recalc();

  this.element.selectAll('.track')
    .data(this.stack)
    .style('width', width + 'px')
    .transition().duration(800)
    .style('top', (d) => { return (d.sy || 0) + 'px'; })
    .style('height', (d) => { return (d.height || 0) + 'px'; });
};


Stckr.prototype.disable = function() {
  // Removing the '.drag' namespace detaches all listeners installed by d3.drag
  this.element.selectAll('.track').on('.drag', null);
  this.enabled = false;
};

Stckr.prototype.enable = function() {
  var tracks = this.element.selectAll('.track');
  var _this = this;

  var drag = d3.drag()
    .on('start', function(event, d) {
      var target = d3.select(event.sourceEvent.target);
      if (_this.useDragHandle === true && target.classed('track-handle') !== true) return;

      d.active = true;
      d3.select(this).classed('active-track', true);
    })
    .on('drag', function(event, d) {
      if (d.active === false) return;

      d.dy += event.dy;
      d.direction = event.dy;

      d3.select(this)
        .style('transform', 'translate(' + 0 + 'px,' + d.dy + 'px)')
        .style('z-index', 10);
      _this.reorder();
    })
    .on('end', function(event, d) {
      if (d.active === false) return;

      d.dy = 0;
      d.direction = 0;

      d.active = false;
      d3.select(this)
        .classed('active-track', false)
        .style('transform', 'translate(' + 0 + 'px,' + d.dy + 'px)')
        .style('z-index', 1);

      _this.recalc();
      _this.element.selectAll('.track')
        .style('top', (t) => { return (t.sy || 0) + 'px'; });
      _this.dragEndFn();
    });

  tracks.call(drag);
  this.enabled = true;
};


Stckr.prototype.reorder = function() {
  var active = this.element.select('.active-track').datum();
  var _this = this;

  if (!active) return;


  function swap(current, target) {
    var tmp = current.order;
    current.order = target.order;
    target.order = tmp;
    _this.recalc();
    _this.element.selectAll('.track')
      .filter(function(d) { return d.trackId !== current.trackId; })
      .style('top', function(d) { return (d.sy || 0) + 'px'; });
    current.direction = 0;
  }


  if (active.direction < 0) { // Moving up
    var checkId = active.order - 1;
    if (checkId < 0) return;
    var target = _this.getByOrder(checkId);
    var targetHeight = target.weight * _this.baseHeight;

    if (active.sy + active.dy > target.sy + 0.5*targetHeight) return;
    swap(active, target);
  } else { // Moving down
    var nextId = active.order + 1;
    if (nextId >= this.stack.length) return;
    var next = _this.getByOrder(nextId);
    var nextHeight = next.weight * _this.baseHeight;

    if (active.sy + active.dy + 0.5*nextHeight < next.sy) return;
    swap(active, next);
  }
};
