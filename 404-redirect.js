/* 404.html 전용 — 잘못된 주소로 들어와도 같은 쿼리(?preview=·?demo=·?c=·?card=)를 지켜 첫 화면으로 보낸다.
   인라인 스크립트를 피하려고 별도 파일로 둔다 (v1.1.7). */
location.replace('/saengil-bureuming/' + location.search);
