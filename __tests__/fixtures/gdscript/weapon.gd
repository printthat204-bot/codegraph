class_name Weapon
extends Node

signal fired(amount: int)

const DEFAULT_DAMAGE := 10

var damage: int = DEFAULT_DAMAGE

func fire(amount: int) -> void:
	damage = amount
	fired.emit(amount)

func reload() -> void:
	damage = DEFAULT_DAMAGE
