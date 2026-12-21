import 'package:flutter_test/flutter_test.dart';
import 'package:volti_cliente/core/geo.dart';

void main() {
  test('clock formata cronometro', () {
    expect(clock(734), '12:14');
    expect(clock(3725), '1:02:05');
  });
  test('walking minutes nunca mostra km rodados e minimo 1', () {
    expect(walkingMinutes(10), 1);
    expect(walkingMinutes(400), 5);
    expect(walkingDistanceLabel(310), '310 m');
  });
}
