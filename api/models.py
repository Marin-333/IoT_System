from sqlalchemy import Column, Integer, Float, DateTime
from sqlalchemy.sql import func
from database import Base
from datetime import datetime

class Sensor(Base):
    __tablename__ = 'sensores'
    id = Column(Integer, primary_key=True, index=True)
    temperatura = Column(Float, nullable=False)
    humedad = Column(Float, nullable=False)
    luz = Column(Float, nullable=False)
    timestamp = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    
    def __repr__(self):
        return f"<Sensor(id={self.id}, temp={self.temperatura}°C, hum={self.humedad}%, luz={self.luz}lux, time={self.timestamp})>"
