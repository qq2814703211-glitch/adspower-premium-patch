window.onload = function () {
    var type = 'global';
    var searchStr = window.location.search;
    if (searchStr.indexOf('global') !== -1) type = 'global';
    if (searchStr.indexOf('net') !== -1) type = 'net';
    if (searchStr.indexOf('staff') !== -1) type = 'staff';
    var img = document.createElement('img');
    img.style = 'width: 100px;margin:20px';
    img.src = '../icons/'+ type +'/start.png';
    document.querySelector('.pre-box').prepend(img);
    var key = 'Loading';
    var i = 0;
    clearInterval(timer);
    var timer = setInterval(function () {
        i = ++i % 4;
        document.getElementById('text').innerHTML = key + Array(i + 1).join('.');
    }, 500);
};
